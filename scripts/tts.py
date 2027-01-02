import json, os, subprocess, wave

# Repo root, resolved relative to this file (scripts/tts.py).
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
VOICES = {
    "es": (f"{ROOT}/.voices/es_MX-claude-high.onnx", "\u00a1Corre y se va!"),
    "en": (f"{ROOT}/.voices/en_US-lessac-high.onnx", "Here it comes!"),
    "pl": (f"{ROOT}/.voices/pl_PL-gosia-medium.onnx", "Uwaga, zaczynamy!"),
}
cards = json.load(open(f"{ROOT}/data/cards.json"))


def synth(voice, text, path):
    subprocess.run(
        ["piper", "-m", voice, "-f", path],
        input=text.encode("utf-8"), check=True,
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )


for lang, (voice, intro) in VOICES.items():
    out = f"{ROOT}/public/audio/{lang}"
    os.makedirs(out, exist_ok=True)
    synth(voice, intro, f"{out}/intro.wav")
    for c in cards:
        synth(voice, c[lang], f"{out}/{c['id']}.wav")
    # sanity
    bad = []
    for f in [f"{out}/intro.wav"] + [f"{out}/{c['id']}.wav" for c in cards]:
        with wave.open(f) as w:
            if w.getnframes() / w.getframerate() < 0.2:
                bad.append(os.path.basename(f))
    print(f"{lang}: rendered 55 files, short={bad or 'none'}")
