#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
ROOT="$HOME/capstone-dcu-v1"
cd "$ROOT"
MODE="${1:-pilot}"
[[ "$MODE" == pilot || "$MODE" == full ]] || exit 2
[[ -f "$ROOT/Dataset DCU.zip" && -x "$ROOT/.venv/bin/python" ]] || { echo 'STOP: ZIP or venv missing'; exit 1; }
OUT="$ROOT/training_${MODE}_$(date +%Y%m%d_%H%M%S)"
REPO="$ROOT/paddleocr-training-v3.3.2"
WEIGHTS="$ROOT/models/latin_PP-OCRv5_mobile_rec_pretrained.pdparams"
export HOME="$ROOT/runtime-home"
export OMP_NUM_THREADS=1 MKL_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 NUMEXPR_NUM_THREADS=1
export FLAGS_use_mkldnn=0
export PYTHONUNBUFFERED=1
PY="$ROOT/.venv/bin/python"
mkdir -p "$HOME" "$ROOT/models"
# Prevent concurrent training runs from this kit.
exec 9>"$ROOT/.dcu-training.lock"
flock -n 9 || { echo 'STOP: another DCU training process active'; exit 1; }
if [[ ! -d "$REPO/.git" ]]; then
  git clone --depth 1 --branch v3.3.2 https://github.com/PaddlePaddle/PaddleOCR.git "$REPO"
fi
[[ "$(git -C "$REPO" describe --tags --exact-match HEAD)" == v3.3.2 ]] || exit 1
"$PY" -m pip install --no-cache-dir pymupdf scikit-image lmdb rapidfuzz cython 'albumentations==1.4.24'
"$PY" -m pip check
if [[ ! -s "$WEIGHTS" ]]; then
  curl -fL --retry 3 --connect-timeout 30 -o "$WEIGHTS.part" 'https://paddle-model-ecology.bj.bcebos.com/paddlex/official_pretrained_model/latin_PP-OCRv5_mobile_rec_pretrained.pdparams'
  mv "$WEIGHTS.part" "$WEIGHTS"
fi
nice -n 15 "$PY" "$ROOT/training_kit/prepare.py" --zip "$ROOT/Dataset DCU.zip" --out "$OUT" --repo "$REPO" --weights "$WEIGHTS" --mode "$MODE"
cd "$REPO"
# Baseline uses original pretrained weights; validation is held out of training.
nice -n 15 "$PY" tools/eval.py -c "$OUT/config.yml" 2>&1 | tee "$OUT/baseline.log"
nice -n 15 "$PY" tools/train.py -c "$OUT/config.yml" 2>&1 | tee "$OUT/training.log"
BEST="$OUT/checkpoints/best_accuracy.pdparams"
[[ -s "$BEST" ]] || BEST="$OUT/checkpoints/latest.pdparams"
[[ -s "$BEST" ]] || { echo 'STOP: no trained checkpoint'; exit 1; }
nice -n 15 "$PY" tools/eval.py -c "$OUT/config.yml" -o "Global.checkpoints=$BEST" 2>&1 | tee "$OUT/validation_after.log"
echo "TRAINING COMPLETED: $OUT"
echo "CHECKPOINT: $BEST"
