import base64
import json
import logging
import math
import os
import subprocess
import tempfile

from pathlib import Path

from openai import OpenAI


logger = logging.getLogger(__name__)

MAX_VIDEO_BYTES = 50 * 1024 * 1024
MAX_VIDEO_SECONDS = 180


class CreatorMediaError(RuntimeError):
    pass


def run_media_command(arguments, timeout=30):
    try:
        result = subprocess.run(
            arguments,
            stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            check=True,
            timeout=timeout,
        )
    except (
        OSError,
        subprocess.CalledProcessError,
        subprocess.TimeoutExpired,
    ):
        raise CreatorMediaError(
            f"Prelucrarea cu {arguments[0]} a eșuat."
        ) from None

    return result.stdout


def inspect_video(video_path):
    path = Path(video_path).resolve()

    if not path.is_file():
        raise CreatorMediaError("Fișierul video nu există.")

    if not 0 < path.stat().st_size <= MAX_VIDEO_BYTES:
        raise CreatorMediaError(
            "Clipul trebuie să aibă cel mult 50 MiB."
        )

    raw = run_media_command([
        "ffprobe",
        "-v", "error",
        "-protocol_whitelist", "file,pipe",
        "-show_entries", "format=duration:stream=codec_type",
        "-of", "json",
        str(path),
    ])

    try:
        metadata = json.loads(raw)
        duration = float(metadata["format"]["duration"])
        streams = metadata.get("streams", [])
    except (ValueError, KeyError, TypeError):
        raise CreatorMediaError(
            "Nu putem determina durata clipului."
        ) from None

    if (
        not math.isfinite(duration)
        or duration <= 0
        or duration > MAX_VIDEO_SECONDS
    ):
        raise CreatorMediaError(
            "Pentru această versiune analizăm clipuri "
            "cu durata de maximum 180 de secunde."
        )

    if not any(
        stream.get("codec_type") == "video"
        for stream in streams
    ):
        raise CreatorMediaError(
            "Fișierul nu conține un flux video."
        )

    has_audio = any(
        stream.get("codec_type") == "audio"
        for stream in streams
    )

    return path, duration, has_audio


def extract_frames(path, duration):
    frames = []

    for fraction in (0, 0.05, 0.20, 0.40, 0.65, 0.85):
        timestamp = round(duration * fraction, 3)

        image = run_media_command([
            "ffmpeg",
            "-hide_banner",
            "-loglevel", "error",
            "-nostdin",
            "-protocol_whitelist", "file,pipe",
            "-threads", "1",
            "-ss", str(timestamp),
            "-i", str(path),
            "-map", "0:v:0",
            "-frames:v", "1",
            "-vf", (
                "scale=640:640:"
                "force_original_aspect_ratio=decrease:"
                "force_divisible_by=2"
            ),
            "-threads", "1",
            "-c:v", "mjpeg",
            "-q:v", "4",
            "-f", "image2pipe",
            "pipe:1",
        ])

        if not image.startswith(b"\xff\xd8"):
            raise CreatorMediaError(
                "Nu am putut extrage un cadru JPEG."
            )

        encoded = base64.b64encode(image).decode("ascii")
        image_url = "data:image/jpeg;base64," + encoded

        if len(image_url) > 1_400_000:
            raise CreatorMediaError(
                "Cadrul extras depășește limita agentului."
            )

        frames.append({
            "timestamp_seconds": timestamp,
            "image_data_url": image_url,
        })

    return frames


def transcribe_audio(audio_path):
    api_key = os.getenv("OPENAI_API_KEY", "").strip()

    if not api_key:
        return "", "not_configured"

    model = (
        os.getenv("OPENAI_TRANSCRIPTION_MODEL", "").strip()
        or "gpt-transcribe"
    )

    try:
        with OpenAI(
            api_key=api_key,
            timeout=60.0,
            max_retries=0,
        ) as client:
            with audio_path.open("rb") as audio_file:
                response = client.audio.transcriptions.create(
                    model=model,
                    file=audio_file,
                    prompt=(
                        "Transcrie numai vorbirea inteligibilă. "
                        "Nu inventa replici pentru muzică, "
                        "zgomote sau pauze."
                    ),
                )

        text = (response.text or "").strip()
        return text, "completed" if text else "empty"

    except Exception as exc:
        logger.warning(
            "Creator transcription failed: error_type=%s",
            type(exc).__name__,
        )

        return "", "error"


def prepare_video_sample(
    video_path,
    post_id,
    transcribe=True,
):
    path, duration, has_audio = inspect_video(video_path)
    frames = extract_frames(path, duration)

    transcript = ""
    transcription_status = "no_audio"

    if has_audio:
        with tempfile.TemporaryDirectory(
            prefix="campaignos_audio_"
        ) as temporary_dir:
            audio_path = Path(temporary_dir) / "speech.mp3"

            try:
                run_media_command([
                    "ffmpeg",
                    "-hide_banner",
                    "-loglevel", "error",
                    "-nostdin",
                    "-y",
                    "-protocol_whitelist", "file,pipe",
                    "-threads", "1",
                    "-i", str(path),
                    "-map", "0:a:0",
                    "-vn",
                    "-ac", "1",
                    "-ar", "16000",
                    "-c:a", "libmp3lame",
                    "-b:a", "64k",
                    str(audio_path),
                ])

                if transcribe:
                    transcript, transcription_status = (
                        transcribe_audio(audio_path)
                    )
                else:
                    transcription_status = "skipped"

            except CreatorMediaError:
                transcription_status = "audio_extraction_failed"

    return {
        "post_id": str(post_id),
        "duration_seconds": round(duration, 3),
        "transcript": transcript,
        "transcription_status": transcription_status,
        "frames": frames,
    }