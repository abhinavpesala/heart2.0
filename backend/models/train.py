!pip install lime 
import glob
import joblib
import numpy as np
import pandas as pd
import optuna
import shap
import lime
from lime.lime_tabular import LimeTabularExplainer
from scipy.optimize import minimize
from scipy.special import logit, expit
from sklearn.base import clone
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import ExtraTreesClassifier
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression, LogisticRegressionCV
from sklearn.metrics import (
    accuracy_score, average_precision_score, balanced_accuracy_score,
    brier_score_loss, cohen_kappa_score, confusion_matrix, f1_score, fbeta_score,
    log_loss, matthews_corrcoef, precision_score, recall_score, roc_auc_score, roc_curve
)

from sklearn.model_selection import RepeatedStratifiedKFold, StratifiedKFold
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from catboost import CatBoostClassifier, Pool

optuna.logging.set_verbosity(optuna.logging.WARNING)
print("All libraries loaded cleanly!")
csv_files = glob.glob('/kaggle/input/**/*.csv', recursive=True)
print("Found CSV files:", csv_files)
df = pd.read_csv(csv_files[0])
print("dataset done")
for col in df.select_dtypes(include=['object']).columns:
    df[col] = df[col].astype(str).str.strip()

df['Sex'] = df['Sex'].replace({'Fmale': 'Female'})
df['VHD'] = df['VHD'].replace({'mild': 'Mild'})

# Remove direct angiography leakage columns
leakage_cols = ['LAD', 'LCX', 'RCA']
df_clean = df.drop(columns=[c for c in leakage_cols if c in df.columns])

X = df_clean.drop(columns=['Cath'])
y = df_clean['Cath'].map({'CAD': 1, 'Normal': 0})

cat_features = X.select_dtypes(include=['object']).columns.tolist()
num_features = [col for col in X.columns if col not in cat_features]

for col in cat_features:
    X[col] = X[col].fillna('Missing').astype(str)

for col in num_features:
    X[col] = pd.to_numeric(X[col], errors='coerce')

def add_cardiology_features(df_in):
    d = df_in.copy()
    if {'Weight', 'Length'}.issubset(d.columns):
        d['BMI'] = d['Weight'] / ((d['Length'] / 100.0) ** 2 + 1e-5)
    if {'Neut', 'Lymph'}.issubset(d.columns):
        d['NLR'] = d['Neut'] / (d['Lymph'] + 1e-5)
    if {'TG', 'HDL'}.issubset(d.columns):
        d['TG_HDL_Ratio'] = d['TG'] / (d['HDL'] + 1e-5)
    if {'BP', 'PR'}.issubset(d.columns):
        d['Rate_Pressure_Product'] = d['BP'] * d['PR']
    ecg_cols = [c for c in ['Q Wave', 'St Elevation', 'St Depression', 'Tinversion'] if c in d.columns]
    if ecg_cols:
        d['ECG_Ischemia_Burden'] = d[ecg_cols].sum(axis=1)
    return d

X = add_cardiology_features(X)
num_features = [col for col in X.columns if col not in cat_features]

print(f"Dataset shape: {X.shape} | CAD positive rate: {y.mean():.2%}")

class TemperatureScaler:
    def __init__(self):
        self.temperature = 1.0

    def fit(self, probs, y_true):
        eps = 1e-7
        logits = logit(np.clip(probs, eps, 1.0 - eps))

        def nll_loss(T):
            scaled_probs = expit(logits / T[0])
            return log_loss(y_true, np.clip(scaled_probs, eps, 1.0 - eps), labels=[0, 1])

        res = minimize(nll_loss, x0=[1.0], bounds=[(0.1, 10.0)], method='L-BFGS-B')
        self.temperature = float(res.x[0])
        return self

    def transform(self, probs):
        eps = 1e-7
        logits = logit(np.clip(probs, eps, 1.0 - eps))
        return expit(logits / self.temperature)
class ClinicalSafetyCascade:
    def __init__(self, target_selective_acc=0.92, max_deferral_rate=0.25, conformal_alpha=0.10):
        self.target_selective_acc = target_selective_acc
        self.max_deferral_rate = max_deferral_rate
        self.conformal_alpha = conformal_alpha
        self.decision_thresh = 0.50
        self.conf_thresh = 0.70
        self.std_thresh = 0.15
        self.q_hat_0 = 1.0
        self.q_hat_1 = 1.0

    def _compute_quantile(self, scores):
        n = len(scores)
        if n == 0:
            return 1.0
        q_level = np.ceil((n + 1) * (1.0 - self.conformal_alpha)) / n
        q_level = min(max(q_level, 0.0), 1.0)
        return float(np.quantile(scores, q_level, method='higher'))

    def fit_conformal(self, cal_probs, y_cal):
        """Class-conditional (Mondrian) conformal quantiles for Normal (0) and CAD (1)."""
        cal_probs = np.asarray(cal_probs)
        y_cal = np.asarray(y_cal)

        scores_0 = cal_probs[y_cal == 0]          # 1 - P(Normal) = P(CAD)
        scores_1 = 1.0 - cal_probs[y_cal == 1]    # 1 - P(CAD)

        self.q_hat_0 = self._compute_quantile(scores_0)
        self.q_hat_1 = self._compute_quantile(scores_1)
        return self

    def fit_thresholds(self, cal_probs, cal_member_matrix, y_cal, decision_thresh=0.50):
        """Dynamically selects (conf_thresh, std_thresh) with a 3x penalty for missed CAD."""
        self.decision_thresh = float(decision_thresh)
        cal_probs = np.asarray(cal_probs)
        y_cal = np.asarray(y_cal)

        peak_conf = np.maximum(cal_probs, 1.0 - cal_probs)
        sample_std = np.std(cal_member_matrix, axis=1)

        include_0 = cal_probs <= self.q_hat_0
        include_1 = (1.0 - cal_probs) <= self.q_hat_1
        singleton_mask = (include_0.astype(int) + include_1.astype(int)) == 1
        preds = (cal_probs >= self.decision_thresh).astype(int)

        conf_candidates = np.quantile(peak_conf, np.linspace(0.05, 0.40, 15))
        std_candidates = np.quantile(sample_std, np.linspace(0.60, 0.98, 15))

        best_score = -1.0
        best_pair = (float(np.quantile(peak_conf, 0.15)), float(np.quantile(sample_std, 0.85)))

        for c_th in conf_candidates:
            for s_th in std_candidates:
                acc_mask = (peak_conf >= c_th) & (sample_std <= s_th) & singleton_mask
                auto_rate = float(np.mean(acc_mask))
                if auto_rate < (1.0 - self.max_deferral_rate) or np.sum(acc_mask) < 10:
                    continue

                auto_y = y_cal[acc_mask]
                auto_p = preds[acc_mask]

                fn = np.sum((auto_y == 1) & (auto_p == 0))  # Dangerous missed CAD
                fp = np.sum((auto_y == 0) & (auto_p == 1))  # Benign false alarm
                tn = np.sum((auto_y == 0) & (auto_p == 0))

                auto_npv = tn / (tn + fn) if (tn + fn) > 0 else 1.0
                clinical_sel_acc = 1.0 - ((3.0 * fn + 1.0 * fp) / len(auto_y))

                if clinical_sel_acc >= (self.target_selective_acc - 0.03) and auto_npv >= 0.88:
                    score = 10.0 + auto_rate + 0.15 * clinical_sel_acc + 0.10 * auto_npv
                else:
                    score = clinical_sel_acc + 0.20 * auto_rate

                if score > best_score:
                    best_score = score
                    best_pair = (float(c_th), float(s_th))

        self.conf_thresh, self.std_thresh = best_pair
        return self

    def evaluate_gate(self, probs, member_probs_matrix):
        p1 = np.clip(probs, 1e-7, 1.0 - 1e-7)
        p0 = 1.0 - p1

        peak_conf = np.maximum(p1, p0)
        pass_stage1 = peak_conf >= self.conf_thresh

        sample_std = np.std(member_probs_matrix, axis=1)
        pass_stage2 = pass_stage1 & (sample_std <= self.std_thresh)

        include_0 = (1.0 - p0) <= self.q_hat_0
        include_1 = (1.0 - p1) <= self.q_hat_1
        set_sizes = include_0.astype(int) + include_1.astype(int)
        pass_stage3 = pass_stage2 & (set_sizes == 1)

        return {
            'pass_stage1': pass_stage1,
            'pass_stage2': pass_stage2,
            'accepted_mask': pass_stage3,
            'deferred_mask': ~pass_stage3,
            'set_sizes': set_sizes,
            'peak_conf': peak_conf,
            'sample_std': sample_std
        }
def compute_ensemble_uncertainty(member_probs_matrix):
    n_samples, n_models = member_probs_matrix.shape
    pred_variance = np.mean(np.var(member_probs_matrix, axis=1))

    binary_preds = (member_probs_matrix >= 0.5).astype(int)
    disagreements = []
    for i in range(n_models):
        for j in range(i + 1, n_models):
            disagreements.append(np.mean(binary_preds[:, i] != binary_preds[:, j]))

    avg_pairwise_disagreement = float(np.mean(disagreements)) if disagreements else 0.0
    return float(pred_variance), avg_pairwise_disagreement


def build_preprocessor():
    return ColumnTransformer(
        transformers=[
            ('num', Pipeline([
                ('imputer', SimpleImputer(strategy='median')),
                ('scaler', StandardScaler())
            ]), num_features),
            ('cat', OneHotEncoder(handle_unknown='ignore', sparse_output=False), cat_features)
        ]
    )
def tune_and_get_strict_oof(X_tr, y_tr, inner_cv, n_trials=20, seed=42):
    splits = list(inner_cv.split(X_tr, y_tr))

    def objective(trial):
        params = {
            'iterations': 700,
            'depth': trial.suggest_int('depth', 3, 6),
            'learning_rate': trial.suggest_float('learning_rate', 0.01, 0.15, log=True),
            'l2_leaf_reg': trial.suggest_float('l2_leaf_reg', 1.0, 25.0, log=True),
            'subsample': trial.suggest_float('subsample', 0.65, 1.0),
            'random_strength': trial.suggest_float('random_strength', 0.5, 5.0),
            'bootstrap_type': 'Bernoulli',
            'task_type': 'GPU',
            'devices': '0',
            'eval_metric': 'Logloss',
            'cat_features': cat_features,
            'random_seed': seed,
            'verbose': 0
        }

        oof_preds = np.zeros(len(X_tr))
        inner_aucs = []
        best_iters = []
        fold_artifacts = []

        for in_train_idx, in_val_idx in splits:
            X_in_tr = X_tr.iloc[in_train_idx].copy()
            X_in_val = X_tr.iloc[in_val_idx].copy()
            y_in_tr, y_in_val = y_tr.iloc[in_train_idx], y_tr.iloc[in_val_idx]

            medians = {}
            for col in num_features:
                med = X_in_tr[col].median()
                medians[col] = med
                X_in_tr[col] = X_in_tr[col].fillna(med)
                X_in_val[col] = X_in_val[col].fillna(med)

            model = CatBoostClassifier(**params)
            model.fit(
                X_in_tr, y_in_tr,
                eval_set=(X_in_val, y_in_val),
                early_stopping_rounds=40,
                verbose=False
            )

            preds = model.predict_proba(X_in_val)[:, 1]
            oof_preds[in_val_idx] = preds
            inner_aucs.append(roc_auc_score(y_in_val, preds))
            best_iters.append(max(int(model.get_best_iteration()), 50))
            fold_artifacts.append((model, medians))

        trial.set_user_attr("oof_cb", oof_preds)
        trial.set_user_attr("fold_artifacts", fold_artifacts)
        trial.set_user_attr("optimal_iterations", int(np.mean(best_iters) * 1.20))
        return np.mean(inner_aucs)

    sampler = optuna.samplers.TPESampler(seed=seed,multivariate=True, group=True, n_startup_trials=8)
    study = optuna.create_study(direction='maximize', sampler=sampler)
    study.optimize(objective, n_trials=n_trials, n_jobs=1, show_progress_bar=False)

    best_params = study.best_params.copy()
    best_params['iterations'] = study.best_trial.user_attrs["optimal_iterations"]
    oof_cb = study.best_trial.user_attrs["oof_cb"]
    fold_artifacts = study.best_trial.user_attrs["fold_artifacts"]

    # Precompute inner preprocessed splits once for fast Stage-2 hyperparameter selection
    inner_data = []
    for in_train_idx, in_val_idx in splits:
        prep = build_preprocessor()
        X_in_tr_proc = prep.fit_transform(X_tr.iloc[in_train_idx])
        X_in_val_proc = prep.transform(X_tr.iloc[in_val_idx])
        X_st2_tr = np.column_stack([oof_cb[in_train_idx], X_in_tr_proc])
        X_st2_val = np.column_stack([oof_cb[in_val_idx], X_in_val_proc])
        inner_data.append((in_train_idx, in_val_idx, X_st2_tr, X_st2_val))

    # Dynamically select Logistic Regression C
     # Dynamically select L1-regularized Logistic Regression C (drops noisy features)
    best_lr_auc, best_lr_C, oof_lr = -1.0, 0.5, np.zeros(len(X_tr))
    for c_val in [0.05, 0.1, 0.5, 1.0, 2.0, 5.0]:
        temp_oof = np.zeros(len(X_tr))
        for tr_i, va_i, X_s_tr, X_s_va in inner_data:
            lr_m = LogisticRegression(C=c_val, penalty='l1', solver='liblinear', max_iter=1000, random_state=seed)
            lr_m.fit(X_s_tr, y_tr.iloc[tr_i])
            temp_oof[va_i] = lr_m.predict_proba(X_s_va)[:, 1]
        auc_score = roc_auc_score(y_tr, temp_oof)
        if auc_score > best_lr_auc:
            best_lr_auc, best_lr_C, oof_lr = auc_score, c_val, temp_oof

    # Dynamically select shallow ExtraTrees depth & min_samples_leaf (prevents small-sample memorization)
    best_et_auc, best_et_cfg, oof_et = -1.0, {'max_depth': 4, 'min_samples_leaf': 3}, np.zeros(len(X_tr))
    for depth in (3, 4, 5):
        for min_leaf in (2, 3, 5):
            temp_oof = np.zeros(len(X_tr))
            for tr_i, va_i, X_s_tr, X_s_va in inner_data:
                et_m = ExtraTreesClassifier(
                    n_estimators=200, max_depth=depth, min_samples_leaf=min_leaf,
                    max_features='sqrt', random_state=seed
                )
                et_m.fit(X_s_tr, y_tr.iloc[tr_i])
                temp_oof[va_i] = et_m.predict_proba(X_s_va)[:, 1]
            auc_score = roc_auc_score(y_tr, temp_oof)
            if auc_score > best_et_auc:
                best_et_auc = auc_score
                best_et_cfg = {'max_depth': depth, 'min_samples_leaf': min_leaf}
                oof_et = temp_oof

    stage2_best_params = {'lr_C': best_lr_C, 'et_cfg': best_et_cfg}

    return best_params, stage2_best_params, oof_cb, oof_lr, oof_et, fold_artifacts
def find_exact_optimal_threshold(y_true, oof_probs, beta=1.35):
    """Finds a clinically safe cutoff balancing sensitivity, specificity, and raw accuracy."""
    y_true = np.asarray(y_true)
    oof_probs = np.asarray(oof_probs)

    thresholds = np.linspace(0.35, 0.65, 121)
    best_thresh = 0.50
    best_score = -1.0

    for th in thresholds:
        y_pred = (oof_probs >= th).astype(int)
        bal_acc = balanced_accuracy_score(y_true, y_pred)
        f_beta = fbeta_score(y_true, y_pred, beta=beta, zero_division=0)
        raw_acc = accuracy_score(y_true, y_pred)

        score = 0.45 * f_beta + 0.35 * bal_acc + 0.20 * raw_acc
        if score > best_score:
            best_score = score
            best_thresh = float(th)

    return best_thresh
def compute_ece(y_true, y_prob, n_bins=10):
    y_true = np.asarray(y_true)
    y_prob = np.asarray(y_prob)
    bins = np.linspace(0.0, 1.0, n_bins + 1)
    ece = 0.0
    for i in range(n_bins):
        mask = (y_prob >= bins[i]) & (y_prob < bins[i + 1])
        if np.any(mask):
            ece += np.mean(mask) * abs(np.mean(y_true[mask]) - np.mean(y_prob[mask]))
    return float(ece)

def compute_net_benefit(y_true, y_prob, pt=0.30):
    y_true = np.asarray(y_true)
    y_pred = (np.asarray(y_prob) >= pt).astype(int)
    n = len(y_true)
    tp = np.sum((y_true == 1) & (y_pred == 1))
    fp = np.sum((y_true == 0) & (y_pred == 1))
    return float((tp / n) - (fp / n) * (pt / (1.0 - pt)))

def compute_fold_metrics(y_true, y_prob, threshold=0.5):
    y_pred = (y_prob >= threshold).astype(int)
    cm = confusion_matrix(y_true, y_pred, labels=[0, 1])
    tn, fp, fn, tp = cm.ravel()
    specificity = tn / (tn + fp) if (tn + fp) > 0 else 0.0
    npv = tn / (tn + fn) if (tn + fn) > 0 else 0.0

    return {
        'ROC-AUC': roc_auc_score(y_true, y_prob),
        'PR-AUC': average_precision_score(y_true, y_prob),
        'Accuracy': accuracy_score(y_true, y_pred),
        'Bal_Acc': balanced_accuracy_score(y_true, y_pred),
        'Sens/Rec': recall_score(y_true, y_pred, zero_division=0),
        'Spec': specificity,
        'Precision': precision_score(y_true, y_pred, zero_division=0),
        'NPV': npv,
        'F1': f1_score(y_true, y_pred, zero_division=0),
        'MCC': matthews_corrcoef(y_true, y_pred),
        'Kappa': cohen_kappa_score(y_true, y_pred),
        'Brier': brier_score_loss(y_true, y_prob),
        'LogLoss': log_loss(y_true, np.clip(y_prob, 1e-15, 1 - 1e-15), labels=[0, 1]),
        'ECE': compute_ece(y_true, y_prob),
        'NetBenefit_30': compute_net_benefit(y_true, y_prob, pt=0.30)
    }

n_splits_outer = 5
min_repeats_outer = 3     # Minimum 15 folds
max_repeats_outer = 6     # Maximum 30 folds (auto-stops early once metrics stabilize)
convergence_tol = 0.0015  # Stop if running AUC & Selective Acc shift by < 0.15%

outer_cv = RepeatedStratifiedKFold(n_splits=n_splits_outer, n_repeats=max_repeats_outer, random_state=42)
inner_cv = StratifiedKFold(n_splits=3, shuffle=True, random_state=42)

def nadeau_bengio_std(scores, n_splits=5):
    scores = np.asarray(scores)
    k = len(scores)
    if k <= 1:
        return 0.0
    sample_var = np.var(scores, ddof=1)
    corr_factor = (1.0 / k) + (1.0 / (n_splits - 1))
    return float(np.sqrt(corr_factor * sample_var))

model_names = [
    "1. CatBoost (Optuna Tuned)",
    "2. CatBoost + Logistic Reg (All Features)",
    "3. CatBoost + ExtraTrees (All Features)",
    "4. CatBoost -> Logistic Calibrator (Prob Only)",
    "5. Meta-Learner Fusion (Temp-Scaled)"
]

all_fold_results = {name: [] for name in model_names}
cascade_logs = []

print(f"Configured {n_splits_outer}-fold CV with Adaptive Repeat Stopping (min={min_repeats_outer}, max={max_repeats_outer}, tol={convergence_tol}).")
for fold_idx, (train_idx, test_idx) in enumerate(outer_cv.split(X, y), 1):
    repeat_num = (fold_idx - 1) // n_splits_outer + 1
    fold_num = (fold_idx - 1) % n_splits_outer + 1

    X_train_raw, X_test_raw = X.iloc[train_idx].copy(), X.iloc[test_idx].copy()
    y_train, y_test = y.iloc[train_idx], y.iloc[test_idx]

    # Step A: Dynamic tuning & strict OOF extraction for all 3 base models
    best_params, s2_params, oof_cb_proba, oof_lr_proba, oof_et_proba, inner_artifacts = tune_and_get_strict_oof(
        X_train_raw, y_train, inner_cv=inner_cv, n_trials=20, seed=42 + fold_idx
    )

    inner_test_probas = []
    for m_inner, med_dict in inner_artifacts:
        X_te_imp = X_test_raw.copy()
        for col in num_features:
            X_te_imp[col] = X_te_imp[col].fillna(med_dict[col])
        inner_test_probas.append(m_inner.predict_proba(X_te_imp)[:, 1])

    # Step B: Fit Full-Fold CatBoost with dynamically capped iterations
    X_train_cb = X_train_raw.copy()
    X_test_cb = X_test_raw.copy()
    for col in num_features:
        med = X_train_cb[col].median()
        X_train_cb[col] = X_train_cb[col].fillna(med)
        X_test_cb[col] = X_test_cb[col].fillna(med)

    cb_model = CatBoostClassifier(
        **best_params,
        bootstrap_type='Bernoulli',
        task_type='GPU',
        devices='0',
        eval_metric='Logloss',
        cat_features=cat_features,
        random_seed=42 + fold_idx,
        verbose=0
    )
    cb_model.fit(X_train_cb, y_train)
    test_cb_proba = cb_model.predict_proba(X_test_cb)[:, 1]

    # Step C: Preprocess Clinical Features for Stage-2 Models
    preprocessor = build_preprocessor()
    X_train_proc = preprocessor.fit_transform(X_train_raw)
    X_test_proc = preprocessor.transform(X_test_raw)

    X_train_stage2 = np.column_stack([oof_cb_proba, X_train_proc])
    X_test_stage2 = np.column_stack([test_cb_proba, X_test_proc])

       # Step D: Fit Stage-2 Models using dynamically chosen hyperparameters
    log_reg = LogisticRegression(
        C=s2_params['lr_C'], penalty='l1', solver='liblinear', max_iter=1000, random_state=42 + fold_idx
    )
    log_reg.fit(X_train_stage2, y_train)
    test_lr_proba = log_reg.predict_proba(X_test_stage2)[:, 1]

    et_clf = ExtraTreesClassifier(
        n_estimators=200, **s2_params['et_cfg'], max_features='sqrt', random_state=42 + fold_idx
    )

    et_clf.fit(X_train_stage2, y_train)
    test_et_proba = et_clf.predict_proba(X_test_stage2)[:, 1]

    # Step E: Probability-Only Logistic Calibrator Baseline (with strict inner OOF)
    log_reg_cal = LogisticRegressionCV(Cs=10, cv=inner_cv, random_state=42 + fold_idx)
    log_reg_cal.fit(oof_cb_proba.reshape(-1, 1), y_train)
    oof_lr_cal_proba = np.zeros(len(y_train))
    for c_tr, c_va in inner_cv.split(oof_cb_proba, y_train):
        c_m = LogisticRegression(C=float(log_reg_cal.C_[0]), random_state=42 + fold_idx)
        c_m.fit(oof_cb_proba[c_tr].reshape(-1, 1), y_train.iloc[c_tr])
        oof_lr_cal_proba[c_va] = c_m.predict_proba(oof_cb_proba[c_va].reshape(-1, 1))[:, 1]
    test_lr_cal_proba = log_reg_cal.predict_proba(test_cb_proba.reshape(-1, 1))[:, 1]

    # Step F: Dynamic Meta-Learner Fusion (LogisticRegressionCV) + Temperature Scaling
    oof_meta_X = np.column_stack([oof_cb_proba, oof_lr_proba, oof_et_proba])
    test_meta_X = np.column_stack([test_cb_proba, test_lr_proba, test_et_proba])

    meta_learner = LogisticRegressionCV(Cs=np.logspace(-2, 2, 15), cv=inner_cv, random_state=42 + fold_idx)
    meta_learner.fit(oof_meta_X, y_train)

    oof_fusion_raw = np.zeros(len(y_train))
    for m_tr_idx, m_va_idx in inner_cv.split(oof_meta_X, y_train):
        m_fold = LogisticRegression(C=float(meta_learner.C_[0]), random_state=42 + fold_idx)
        m_fold.fit(oof_meta_X[m_tr_idx], y_train.iloc[m_tr_idx])
        oof_fusion_raw[m_va_idx] = m_fold.predict_proba(oof_meta_X[m_va_idx])[:, 1]

    test_fusion_raw = meta_learner.predict_proba(test_meta_X)[:, 1]

    oof_fusion_cal = np.zeros(len(y_train))
    fold_temps = []
    for t_tr, t_va in inner_cv.split(oof_fusion_raw, y_train):
        ts = TemperatureScaler().fit(oof_fusion_raw[t_tr], y_train.iloc[t_tr])
        oof_fusion_cal[t_va] = ts.transform(oof_fusion_raw[t_va])
        fold_temps.append(ts.temperature)

    temp_scaler = TemperatureScaler()
    temp_scaler.temperature = float(np.median(fold_temps))
    test_fusion_cal = temp_scaler.transform(test_fusion_raw)

    # Step G: Exact Clinical Decision Threshold + 3-Stage Mondrian Safety Cascade
    opt_fusion_thresh = find_exact_optimal_threshold(y_train.values, oof_fusion_cal)

    oof_ens_matrix = np.column_stack([oof_cb_proba, oof_lr_proba, oof_et_proba])
    ensemble_matrix = np.column_stack([test_cb_proba, test_lr_proba, test_et_proba])
    pred_var, pairwise_disagree = compute_ensemble_uncertainty(ensemble_matrix)

    cascade = ClinicalSafetyCascade(target_selective_acc=0.92, max_deferral_rate=0.15, conformal_alpha=0.10)

    cascade.fit_conformal(oof_fusion_cal, y_train.values)
    cascade.fit_thresholds(oof_fusion_cal, oof_ens_matrix, y_train.values, decision_thresh=opt_fusion_thresh)
    gate_out = cascade.evaluate_gate(test_fusion_cal, ensemble_matrix)

    acc_mask = gate_out['accepted_mask']
    coverage = float(np.mean(acc_mask))
    deferral_rate = float(np.mean(gate_out['deferred_mask']))

    if np.sum(acc_mask) > 0:
        selective_acc = accuracy_score(
            y_test.values[acc_mask], (test_fusion_cal[acc_mask] >= opt_fusion_thresh).astype(int)
        )
    else:
        selective_acc = np.nan

    p1_te = test_fusion_cal
    p0_te = 1.0 - p1_te
    true_in_set = np.where(
        y_test.values == 1,
        (1.0 - p1_te) <= cascade.q_hat_1,
        (1.0 - p0_te) <= cascade.q_hat_0
    )

    cascade_logs.append({
        'CB_Optimal_Trees': best_params['iterations'],
        'Dynamic_Decision_Thresh': opt_fusion_thresh,
        'Dynamic_Conf_Thresh': cascade.conf_thresh,
        'Dynamic_Std_Thresh': cascade.std_thresh,
        'Temperature_T': temp_scaler.temperature,
        'Pairwise_Disagreement': pairwise_disagree,
        'Prediction_Variance': pred_var,
        'Stage1_Conf_Pass_Rate': float(np.mean(gate_out['pass_stage1'])),
        'Stage2_Disagree_Pass_Rate': float(np.mean(gate_out['pass_stage2'])),
        'Safe_Automation_Rate': coverage,
        'Cardiologist_Deferral_Rate': deferral_rate,
        'Selective_Accuracy_Automated': selective_acc,
        'Conformal_Empirical_Coverage': float(np.mean(true_in_set)),
        'Avg_Conformal_Set_Size': float(np.mean(gate_out['set_sizes']))
    })

    # Step H: Record Standard Metrics Using Each Model's Own Exact ROC-Optimal Threshold
    fold_preds = {
        "1. CatBoost (Optuna Tuned)": (oof_cb_proba, test_cb_proba),
        "2. CatBoost + Logistic Reg (All Features)": (oof_lr_proba, test_lr_proba),
        "3. CatBoost + ExtraTrees (All Features)": (oof_et_proba, test_et_proba),
        "4. CatBoost -> Logistic Calibrator (Prob Only)": (oof_lr_cal_proba, test_lr_cal_proba),
        "5. Meta-Learner Fusion (Temp-Scaled)": (oof_fusion_cal, test_fusion_cal)
    }
    for name, (oof_p, test_p) in fold_preds.items():
        m_th = find_exact_optimal_threshold(y_train.values, oof_p)
        all_fold_results[name].append(compute_fold_metrics(y_test, test_p, threshold=m_th))

    print(
        f"R{repeat_num}-F{fold_num:02d} | Trees: {best_params['iterations']:3d} | DecTh: {opt_fusion_thresh:.3f} | "
        f"AUC: {all_fold_results['5. Meta-Learner Fusion (Temp-Scaled)'][-1]['ROC-AUC']:.4f} | "
        f"Auto: {coverage*100:5.1f}% | SelAcc: {selective_acc:.4f} | Cov: {np.mean(true_in_set):.4f}"
    )

    if fold_num == n_splits_outer and repeat_num >= min_repeats_outer:
        fusion_aucs = [m['ROC-AUC'] for m in all_fold_results["5. Meta-Learner Fusion (Temp-Scaled)"]]
        sel_accs = [c['Selective_Accuracy_Automated'] for c in cascade_logs]
        auc_delta = abs(np.mean(fusion_aucs) - np.mean(fusion_aucs[:-n_splits_outer]))
        sel_delta = abs(np.mean(sel_accs) - np.mean(sel_accs[:-n_splits_outer]))
        print(f"--> Repeat {repeat_num} Check | AUC Delta: {auc_delta:.5f} | Selective Acc Delta: {sel_delta:.5f}")
        if auc_delta < convergence_tol and sel_delta < convergence_tol:
            print(f"--> Converged after {repeat_num} repeats ({fold_idx} folds)! Stopping early.")
            break
n_completed_folds = len(cascade_logs)

print("\n" + "=" * 140)
print(f"         REPEATED STRATIFIED NESTED CV ({n_completed_folds} FOLDS) - STANDARD METRICS (MEAN +/- STD)         ")
print("=" * 140)
metric_keys = list(all_fold_results[model_names[0]][0].keys())
summary_table = []
for name in model_names:
    row = {'Model': name}
    fold_df = pd.DataFrame(all_fold_results[name])
    for m in metric_keys:
        nb_std = nadeau_bengio_std(fold_df[m].values, n_splits=n_splits_outer)
        row[m] = f"{fold_df[m].mean():.3f}±{nb_std:.2f}"
    summary_table.append(row)
print(pd.DataFrame(summary_table).to_string(index=False))

print("\n" + "=" * 140)
print(f"    DYNAMIC UNCERTAINTY & 3-STAGE MONDRIAN CONFORMAL DEFERRAL CASCADE SUMMARY ({n_completed_folds} FOLDS)    ")
print("=" * 140)
cascade_df = pd.DataFrame(cascade_logs)
cascade_summary = []
for col in cascade_df.columns:
    cascade_summary.append({
        'Safety / Uncertainty Metric': col,
        'Mean': f"{cascade_df[col].mean():.4f}",
        'Std Dev': f"+/- {cascade_df[col].std():.4f}",
        'Min': f"{cascade_df[col].min():.4f}",
        'Max': f"{cascade_df[col].max():.4f}"
    })
print(pd.DataFrame(cascade_summary).to_string(index=False))
print("Refitting final dynamic calibrated production pipeline on 100% of patient records...")
full_cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
full_best_params, full_s2_params, full_oof_cb, full_oof_lr, full_oof_et, full_inner_artifacts = tune_and_get_strict_oof(
    X, y, inner_cv=full_cv, n_trials=25, seed=42
)

full_medians = {col: X[col].median() for col in num_features}
X_full_cb = X.copy()
for col in num_features:
    X_full_cb[col] = X_full_cb[col].fillna(full_medians[col])

final_cb_model = CatBoostClassifier(
    **full_best_params,
    bootstrap_type='Bernoulli',
    task_type='GPU',
    devices='0',
    eval_metric='Logloss',
    cat_features=cat_features,
    random_seed=42,
    verbose=0
)
final_cb_model.fit(X_full_cb, y)

final_preprocessor = build_preprocessor()
X_full_proc = final_preprocessor.fit_transform(X)
X_full_stage2 = np.column_stack([full_oof_cb, X_full_proc])

final_log_reg = LogisticRegression(
    C=full_s2_params['lr_C'], penalty='l1', solver='liblinear', max_iter=1000, random_state=42
).fit(X_full_stage2, y)
final_et_clf = ExtraTreesClassifier(
    n_estimators=200, **full_s2_params['et_cfg'], max_features='sqrt', random_state=42
).fit(X_full_stage2, y)

full_oof_meta_X = np.column_stack([full_oof_cb, full_oof_lr, full_oof_et])
final_meta_learner = LogisticRegressionCV(Cs=np.logspace(-2, 2, 15), cv=full_cv, random_state=42).fit(full_oof_meta_X, y)

full_oof_fusion_raw = np.zeros(len(y))
for m_tr_idx, m_va_idx in full_cv.split(full_oof_meta_X, y):
    m_fold = LogisticRegression(C=float(final_meta_learner.C_[0]), random_state=42)
    m_fold.fit(full_oof_meta_X[m_tr_idx], y.iloc[m_tr_idx])
    full_oof_fusion_raw[m_va_idx] = m_fold.predict_proba(full_oof_meta_X[m_va_idx])[:, 1]

full_oof_fusion_cal = np.zeros(len(y))
full_fold_temps = []
for t_tr, t_va in full_cv.split(full_oof_fusion_raw, y):
    ts = TemperatureScaler().fit(full_oof_fusion_raw[t_tr], y.iloc[t_tr])
    full_oof_fusion_cal[t_va] = ts.transform(full_oof_fusion_raw[t_va])
    full_fold_temps.append(ts.temperature)

final_temp_scaler = TemperatureScaler()
final_temp_scaler.temperature = float(np.median(full_fold_temps))
final_opt_thresh = find_exact_optimal_threshold(y.values, full_oof_fusion_cal)
final_cascade = ClinicalSafetyCascade(target_selective_acc=0.92, max_deferral_rate=0.15, conformal_alpha=0.10)
final_cascade.fit_conformal(full_oof_fusion_cal, y.values)
final_cascade.fit_thresholds(full_oof_fusion_cal, full_oof_meta_X, y.values, decision_thresh=final_opt_thresh)

print(
    f"Production fit complete | Trees={full_best_params['iterations']} | DecTh={final_cascade.decision_thresh:.3f} | "
    f"T={final_temp_scaler.temperature:.4f} | ConfTh={final_cascade.conf_thresh:.3f}, StdTh={final_cascade.std_thresh:.3f} | "
    f"q0={final_cascade.q_hat_0:.4f}, q1={final_cascade.q_hat_1:.4f}"
)
class HybridShapLimeExplainer:
    def __init__(self, cb_model, preprocessor, log_reg, et_clf, meta_learner,
                 temp_scaler, cascade, inner_artifacts, X_train_raw,
                 cat_features, num_features, train_medians):
        self.cb_model = cb_model
        self.preprocessor = preprocessor
        self.log_reg = log_reg
        self.et_clf = et_clf
        self.meta_learner = meta_learner
        self.temp_scaler = temp_scaler
        self.cascade = cascade
        self.inner_artifacts = inner_artifacts
        self.cat_features = cat_features
        self.num_features = num_features
        self.train_medians = train_medians
        self.feature_names = X_train_raw.columns.tolist()

        self.cat_mappings = {}
        self.categorical_indices = [self.feature_names.index(c) for c in cat_features]
        self.categorical_names = {}

        X_lime_train = X_train_raw.copy()
        for col in num_features:
            X_lime_train[col] = X_lime_train[col].fillna(train_medians[col])

        for col in cat_features:
            uniques = sorted(X_lime_train[col].astype(str).unique().tolist())
            self.cat_mappings[col] = {val: idx for idx, val in enumerate(uniques)}
            idx_col = self.feature_names.index(col)
            self.categorical_names[idx_col] = uniques
            X_lime_train[col] = X_lime_train[col].map(self.cat_mappings[col])

        self.lime_explainer = LimeTabularExplainer(
            training_data=X_lime_train.values.astype(float),
            feature_names=self.feature_names,
            class_names=['Normal (0)', 'CAD (1)'],
            categorical_features=self.categorical_indices,
            categorical_names=self.categorical_names,
            mode='classification',
            discretize_continuous=True,
            random_state=42
        )

    def _decode_lime_matrix(self, num_matrix):
        df_pert = pd.DataFrame(num_matrix, columns=self.feature_names)
        for col in self.num_features:
            df_pert[col] = pd.to_numeric(df_pert[col], errors='coerce').fillna(self.train_medians[col])
        for col in self.cat_features:
            inv_map = {idx: val for val, idx in self.cat_mappings[col].items()}
            df_pert[col] = df_pert[col].round().astype(int).map(inv_map).fillna('Missing').astype(str)
        return df_pert

    def predict_components_from_df(self, df_input):
        df_cb = df_input.copy()
        for col in self.num_features:
            df_cb[col] = df_cb[col].fillna(self.train_medians[col])

        cb_p = self.cb_model.predict_proba(df_cb)[:, 1]
        X_proc = self.preprocessor.transform(df_input)
        X_st2 = np.column_stack([cb_p, X_proc])

        lr_p = self.log_reg.predict_proba(X_st2)[:, 1]
        et_p = self.et_clf.predict_proba(X_st2)[:, 1]

        meta_X = np.column_stack([cb_p, lr_p, et_p])
        raw_fusion = self.meta_learner.predict_proba(meta_X)[:, 1]
        cal_fusion = self.temp_scaler.transform(raw_fusion)
        ens_matrix = np.column_stack([cb_p, lr_p, et_p])
        return cal_fusion, ens_matrix

    def _lime_predict_fn(self, num_array):
        df_pert = self._decode_lime_matrix(num_array)
        cal_fusion, _ = self.predict_components_from_df(df_pert)
        return np.column_stack([1.0 - cal_fusion, cal_fusion])

    def explain_patient(self, patient_row_df, actual_label=None, top_k=8):
        cal_fusion, ens_matrix = self.predict_components_from_df(patient_row_df)
        p1 = float(cal_fusion[0])
        p0 = 1.0 - p1
        gate = self.cascade.evaluate_gate(np.array([p1]), ens_matrix)

        df_cb = patient_row_df.copy()
        for col in self.num_features:
            df_cb[col] = df_cb[col].fillna(self.train_medians[col])
        pool = Pool(df_cb, cat_features=self.cat_features)
        shap_vals = self.cb_model.get_feature_importance(pool, type='ShapValues')[0, :-1]

        patient_num = patient_row_df.copy()
        for col in self.num_features:
            patient_num[col] = patient_num[col].fillna(self.train_medians[col])
        for col in self.cat_features:
            val_str = str(patient_num[col].iloc[0])
            patient_num[col] = self.cat_mappings[col].get(val_str, 0)

        lime_exp = self.lime_explainer.explain_instance(
            data_row=patient_num.values[0].astype(float),
            predict_fn=self._lime_predict_fn,
            num_features=len(self.feature_names),
            num_samples=600
        )

        lime_weights = np.zeros(len(self.feature_names))
        for feat_idx, weight in lime_exp.local_exp[1]:
            lime_weights[feat_idx] = weight

        shap_norm = shap_vals / (np.max(np.abs(shap_vals)) + 1e-9)
        lime_norm = lime_weights / (np.max(np.abs(lime_weights)) + 1e-9)
        hybrid_score = 0.60 * shap_norm + 0.40 * lime_norm

        reasons = []
        if not gate['pass_stage1'][0]:
            reasons.append(f"FAILED Stage 1 (Confidence): Peak prob {max(p1, p0):.3f} < {self.cascade.conf_thresh:.3f}")
        if gate['pass_stage1'][0] and not gate['pass_stage2'][0]:
            reasons.append(f"FAILED Stage 2 (Ensemble Disagreement): Model std {gate['sample_std'][0]:.3f} > {self.cascade.std_thresh:.3f}")
        if gate['pass_stage2'][0] and gate['set_sizes'][0] != 1:
            reasons.append(f"FAILED Stage 3 (Mondrian Conformal Set): Set size = {gate['set_sizes'][0]} (q0={self.cascade.q_hat_0:.3f}, q1={self.cascade.q_hat_1:.3f})")

        decision_str = "SAFE CLINICAL AUTOMATION (ACCEPTED)" if gate['accepted_mask'][0] else "URGENT DEFERRAL TO CARDIOLOGIST (REJECTED)"
        if not reasons:
            reasons.append(
                f"PASSED all 3 stages (Conf={max(p1, p0):.3f}, ModelStd={gate['sample_std'][0]:.3f}, Conformal Set Size=1)"
            )

        rows = []
        for idx, feat in enumerate(self.feature_names):
            raw_val = patient_row_df[feat].iloc[0]
            same_sign = (np.sign(shap_vals[idx]) == np.sign(lime_weights[idx])) or (abs(lime_weights[idx]) < 1e-4)
            rows.append({
                'Feature': feat,
                'Patient_Value': raw_val,
                'SHAP_LogOdds': round(float(shap_vals[idx]), 4),
                'LIME_Weight': round(float(lime_weights[idx]), 4),
                'Hybrid_Score': round(float(hybrid_score[idx]), 4),
                'Direction': 'Increases CAD Risk (+)' if hybrid_score[idx] > 0 else 'Lowers CAD Risk (-)',
                'Consensus': 'AGREE' if same_sign else 'CONFLICT'
            })

        exp_df = pd.DataFrame(rows)
        exp_df['Abs_Hybrid'] = exp_df['Hybrid_Score'].abs()
        exp_df = exp_df.sort_values(by='Abs_Hybrid', ascending=False).drop(columns=['Abs_Hybrid']).head(top_k)

        print("\n" + "=" * 105)
        print(f"PATIENT CLINICAL AUDIT | Decision: {decision_str}")
        print("=" * 105)
        pred_label = "CAD (1)" if p1 >= self.cascade.decision_thresh else "Normal (0)"
        actual_str = f" | Actual: {'CAD (1)' if actual_label == 1 else 'Normal (0)'}" if actual_label is not None else ""
        print(f"WHAT HAPPENED : Predicted = {pred_label} (Calibrated P(CAD) = {p1:.4f}, Cutoff = {self.cascade.decision_thresh:.3f}){actual_str}")
        print(f"WHY IT HAPPENED: {' ; '.join(reasons)}")
        print("-" * 105)
        print(exp_df.to_string(index=False))
hybrid_explainer = HybridShapLimeExplainer(
    cb_model=final_cb_model,
    preprocessor=final_preprocessor,
    log_reg=final_log_reg,
    et_clf=final_et_clf,
    meta_learner=final_meta_learner,
    temp_scaler=final_temp_scaler,
    cascade=final_cascade,
    inner_artifacts=full_inner_artifacts,
    X_train_raw=X,
    cat_features=cat_features,
    num_features=num_features,
    train_medians=full_medians
)

full_cal_probs, full_ens_matrix = hybrid_explainer.predict_components_from_df(X)
full_gate = final_cascade.evaluate_gate(full_cal_probs, full_ens_matrix)

accepted_indices = np.where(full_gate['accepted_mask'])[0]
deferred_indices = np.where(full_gate['deferred_mask'])[0]

if len(accepted_indices) > 0:
    hybrid_explainer.explain_patient(X.iloc[[accepted_indices[0]]], actual_label=int(y.iloc[accepted_indices[0]]), top_k=8)

if len(deferred_indices) > 0:
    hybrid_explainer.explain_patient(X.iloc[[deferred_indices[0]]], actual_label=int(y.iloc[deferred_indices[0]]), top_k=8)

pd.DataFrame(summary_table).to_csv('/kaggle/working/summary_table1_classification_metrics.csv', index=False)
pd.DataFrame(cascade_summary).to_csv('/kaggle/working/summary_table2_safety_cascade.csv', index=False)
cascade_df.to_csv(f'/kaggle/working/all_{len(cascade_df)}_folds_cascade_logs.csv', index=False)

final_cb_model.save_model('/kaggle/working/cad_catboost_model.cbm')

pipeline_bundle = {
    'cb_model': final_cb_model,
    'preprocessor': final_preprocessor,
    'log_reg': final_log_reg,
    'et_clf': final_et_clf,
    'meta_learner': final_meta_learner,
    'temp_scaler': final_temp_scaler,
    'cascade': final_cascade,
    'inner_artifacts': full_inner_artifacts,
    'train_medians': full_medians,
    'cat_features': cat_features,
    'num_features': num_features
}
joblib.dump(pipeline_bundle, '/kaggle/working/cad_clinical_cascade_bundle.joblib')

print("\nAll dynamic production models and CSV summary tables saved successfully to /kaggle/working/!")
from scipy import stats

def nadeau_bengio_ttest(scores_a, scores_b, n_splits=5):
    diffs = np.asarray(scores_a) - np.asarray(scores_b)
    k = len(diffs)
    mean_diff = np.mean(diffs)
    var_diff = np.var(diffs, ddof=1)
    corr_se = np.sqrt(((1.0 / k) + (1.0 / (n_splits - 1))) * var_diff)
    t_stat = mean_diff / (corr_se + 1e-12)
    p_val = 2.0 * (1.0 - stats.t.cdf(abs(t_stat), df=k - 1))
    return float(mean_diff), float(p_val)

# 1. Statistical Significance: Meta-Learner Fusion vs. Optuna CatBoost
cb_df = pd.DataFrame(all_fold_results["1. CatBoost (Optuna Tuned)"])
fu_df = pd.DataFrame(all_fold_results["5. Meta-Learner Fusion (Temp-Scaled)"])

print("\n" + "=" * 90)
print("STATISTICAL SIGNIFICANCE: META-LEARNER FUSION VS. OPTUNA CATBOOST (NADEAU-BENGIO T-TEST)")
print("=" * 90)
for metric in ['ROC-AUC', 'PR-AUC', 'LogLoss', 'Brier']:
    diff, p_val = nadeau_bengio_ttest(fu_df[metric], cb_df[metric], n_splits=n_splits_outer)
    print(f"{metric:<10} | Mean Diff: {diff:+.4f} | p-value: {p_val:.4f}")

# 2. Subgroup Fairness Audit (Sex & Age) on Production Cascade
subgroups = {
    'Sex: Male': X['Sex'] == 'Male',
    'Sex: Female': X['Sex'] == 'Female',
    'Age: < 55': X['Age'] < 55,
    'Age: >= 55': X['Age'] >= 55
}

print("\n" + "=" * 90)
print("SUBGROUP FAIRNESS & SAFETY CASCADE AUDIT")
print("=" * 90)
fairness_rows = []
for label, mask in subgroups.items():
    idx = np.where(mask)[0]
    y_sub = y.values[idx]
    p_sub = full_cal_probs[idx]
    acc_sub = full_gate['accepted_mask'][idx]
    preds_sub = (p_sub >= final_cascade.decision_thresh).astype(int)

    sel_acc = accuracy_score(y_sub[acc_sub], preds_sub[acc_sub]) if np.sum(acc_sub) > 0 else np.nan
    fairness_rows.append({
        'Subgroup': label,
        'N': len(idx),
        'ROC-AUC': round(roc_auc_score(y_sub, p_sub), 3),
        'Sensitivity': round(recall_score(y_sub, preds_sub), 3),
        'Specificity': round(recall_score(y_sub, preds_sub, pos_label=0), 3),
        'Auto_Rate': f"{np.mean(acc_sub)*100:.1f}%",
        'Selective_Acc': round(sel_acc, 3)
    })
print(pd.DataFrame(fairness_rows).to_string(index=False))