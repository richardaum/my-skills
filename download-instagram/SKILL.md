---
name: download-instagram
description: Use when the user asks to download an Instagram video, reel or post, or sends an instagram.com link and wants the file, the audio or a transcription.
---

# Download an Instagram video

Uses `yt-dlp`. `<python>` below is the environment's Python: `~/tools/yt-dlp/venv/Scripts/python.exe` on Windows, `~/tools/yt-dlp/venv/bin/python` on Linux and macOS.

## Check the environment

```bash
<python> -m yt_dlp --version
```

If it works, install nothing. If it fails and there is no other `yt-dlp` on the machine, tell the user it needs to be installed and, once they agree:

```bash
python -m venv ~/tools/yt-dlp/venv
<python> -m pip install yt-dlp
```

## Download (Bash)

```bash
<python> -m yt_dlp --no-playlist \
  -o "$HOME/Downloads/instagram-%(id)s.%(ext)s" \
  --no-simulate --print after_move:filepath "<url>"
```

The last line of the output is the file's path. Reply with the full path.

## Audio and transcription

To transcribe, use the `transcribe-audio` skill directly on the `.mp4` (**REQUIRED SUB-SKILL**).
Audio only: `ffmpeg -n -i video.mp4 -vn -c:a copy audio.m4a`. Without `ffmpeg`, use PyAV from the `transcribe-audio` environment.

## When it fails

| Symptom | What to do |
| --- | --- |
| Extraction error on a public post | Update: `<python> -m pip install -U yt-dlp` |
| Asks for login, private post or story | Tell the user; use their browser's cookies only with their permission |
| `Output file does not contain any stream` when extracting audio | The video has no sound; tell the user |
| Post with photos only | `yt-dlp` doesn't download it; tell the user |
| Carousel with several videos | Remove `--no-playlist` and add `%(playlist_index)s` to the file name |
