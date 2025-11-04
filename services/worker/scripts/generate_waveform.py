#!/usr/bin/env python3
"""
Waveform Generation for UI Visualization
Generates PNG waveform image from audio file
"""

import sys
import json
import librosa
import numpy as np
from PIL import Image, ImageDraw

def generate_waveform(
    audio_path,
    output_path,
    width=1800,
    height=280,
    samples=1800,
    bg_color='#191414',
    wave_color='#1db954',
    progress_color='#1ed760'
):
    """
    Generate waveform image from audio file

    Args:
        audio_path: Path to audio file
        output_path: Path for output PNG
        width: Image width in pixels
        height: Image height in pixels
        samples: Number of waveform samples
        bg_color: Background color (hex)
        wave_color: Waveform color (hex)
        progress_color: Progress indicator color (hex)

    Returns:
        Dict with success status and metadata
    """
    try:
        # Load audio file
        y, sr = librosa.load(audio_path, sr=None, mono=True)
        duration = librosa.get_duration(y=y, sr=sr)

        # Resample to desired number of samples
        samples_per_pixel = len(y) // samples
        if samples_per_pixel < 1:
            samples_per_pixel = 1

        # Calculate RMS energy for each segment
        waveform_data = []
        for i in range(samples):
            start_idx = i * samples_per_pixel
            end_idx = min(start_idx + samples_per_pixel, len(y))

            if start_idx < len(y):
                segment = y[start_idx:end_idx]
                rms = np.sqrt(np.mean(segment ** 2))
                waveform_data.append(float(rms))
            else:
                waveform_data.append(0.0)

        # Normalize to 0-1 range
        max_val = max(waveform_data) if len(waveform_data) > 0 else 1.0
        if max_val > 0:
            waveform_data = [val / max_val for val in waveform_data]

        # Create image
        img = Image.new('RGB', (width, height), bg_color)
        draw = ImageDraw.Draw(img)

        # Draw waveform
        bar_width = width / samples
        for i, amplitude in enumerate(waveform_data):
            # Calculate bar height (symmetrical around center)
            bar_height = int(amplitude * (height * 0.8))

            # Center position
            center_y = height // 2

            # Top and bottom of bar
            y_top = center_y - (bar_height // 2)
            y_bottom = center_y + (bar_height // 2)

            # X position
            x_left = int(i * bar_width)
            x_right = int((i + 1) * bar_width)

            # Draw bar
            draw.rectangle(
                [(x_left, y_top), (x_right, y_bottom)],
                fill=wave_color,
                outline=wave_color
            )

        # Save image
        img.save(output_path, 'PNG', optimize=True)

        # Calculate peak data for interactive waveform
        # Downsample to ~200 points for efficient frontend rendering
        peak_samples = 200
        peak_data = []
        segment_size = len(waveform_data) // peak_samples

        for i in range(peak_samples):
            start = i * segment_size
            end = min(start + segment_size, len(waveform_data))
            if start < len(waveform_data):
                segment = waveform_data[start:end]
                peak = max(segment) if segment else 0.0
                peak_data.append(float(peak))
            else:
                peak_data.append(0.0)

        result = {
            'success': True,
            'output_path': output_path,
            'width': width,
            'height': height,
            'samples': samples,
            'duration': float(duration),
            'peak_data': peak_data,  # For frontend visualization
            'max_amplitude': float(max_val)
        }

        return result

    except Exception as e:
        import traceback
        return {
            'success': False,
            'error': str(e),
            'traceback': traceback.format_exc()
        }

if __name__ == '__main__':
    if len(sys.argv) < 3:
        print(json.dumps({
            'error': 'Usage: generate_waveform.py <input_audio> <output_png> [width] [height] [samples]'
        }))
        sys.exit(1)

    audio_path = sys.argv[1]
    output_path = sys.argv[2]
    width = int(sys.argv[3]) if len(sys.argv) > 3 else 1800
    height = int(sys.argv[4]) if len(sys.argv) > 4 else 280
    samples = int(sys.argv[5]) if len(sys.argv) > 5 else 1800

    result = generate_waveform(
        audio_path,
        output_path,
        width,
        height,
        samples
    )

    print(json.dumps(result))
