---
name: transcribe-audio
description: Use when the user asks to transcribe an audio or video file (WhatsApp voice message, .ogg, .opus, .m4a, .mp3, .wav, .mp4), wants the text of a recording, or mentions Whisper, faster-whisper or large-v3.
---

# Transcribe audio

Transcribes on the user's own machine with Whisper large-v3 (`faster-whisper`), on the GPU when there is one. The audio and the text never go to an external service.

`<skill>` below is the folder this file is in. `<python>` is the environment's Python: `~/tools/whisper/venv/Scripts/python.exe` on Windows, `~/tools/whisper/venv/bin/python` on Linux and macOS.

## 1. Check the environment

```bash
<python> -c "import faster_whisper"
```

If it works, go to step 2 and install nothing. If it fails, look for another environment that has `faster-whisper` before creating one. If there is none, tell the user what will be installed (the packages, plus about 3 GB for the model on the first run) and, once they agree:

```bash
python -m venv ~/tools/whisper/venv
<python> -m pip install faster-whisper
<python> -m pip install nvidia-cublas-cu12 "nvidia-cudnn-cu12==9.*"   # only with an NVIDIA GPU
```

FFmpeg is not needed. On Linux, the GPU also needs `LD_LIBRARY_PATH` set before Python starts:

```bash
export LD_LIBRARY_PATH=$(<python> -c 'import os, nvidia.cublas.lib as b, nvidia.cudnn.lib as d; print(os.path.dirname(b.__file__) + ":" + os.path.dirname(d.__file__))')
```

## 2. Transcribe

```bash
<python> <skill>/scripts/transcribe.py "<media>" "<output.txt>" --language <code>
```

- Pass `--language` (`pt`, `en`, `es`...) when you know the language. Without it, Whisper detects it from the start of the audio.
- The output has one `[mm:ss] text` line per segment, with silence filtered out.
- An existing output is only replaced with `--force`.
- For a long recording, run it in the background: the file fills in as it goes.
- On the CPU it is much slower. `--model medium` or `--model small` trades accuracy for speed; tell the user if you use one.

## 3. Deliver

1. Read the `.txt` and check that it makes sense. Proper names and technical terms are often wrong: point out the doubtful ones instead of silently correcting them.
2. Say that the transcription is automatic and may contain errors.
3. If the user asked for a `.md`, include a header (source file, date, duration, "Whisper large-v3, automatic, may contain errors") and the speech as a quote, then delete the temporary `.txt`.
4. Leave the original media where it is. Delete only copies you made.

## When it fails

| Symptom | What to do |
| --- | --- |
| `GPU failed, using the CPU` | The transcription continues on the CPU. The message gives the reason: missing CUDA library (step 1) or not enough GPU memory (close what is using it). Don't reinstall the environment |
| Empty output | The filter found no speech. Check that the file has sound |
| Wrong language or meaningless text | Run again with `--language` and `--force` |
