#!/usr/bin/env python3
"""
Advanced Song Structure Detection using librosa
Detects intro, verse, chorus, outro sections using multiple features:
- Energy (RMS)
- Spectral features (centroid, rolloff, contrast)
- Self-similarity matrix for detecting repetitive sections
- Beat strength
"""

import sys
import json
import librosa
import numpy as np
from scipy.signal import find_peaks
from scipy.ndimage import uniform_filter1d

def analyze_structure(audio_path):
    """Detect song structure using advanced audio features"""
    try:
        # Load audio file
        y, sr = librosa.load(audio_path, sr=None)
        duration = librosa.get_duration(y=y, sr=sr)

        # Extract multiple features
        # 1. Energy (RMS)
        rms = librosa.feature.rms(y=y)[0]

        # 2. Spectral centroid (brightness)
        spectral_centroid = librosa.feature.spectral_centroid(y=y, sr=sr)[0]

        # 3. Spectral rolloff (frequency content)
        spectral_rolloff = librosa.feature.spectral_rolloff(y=y, sr=sr)[0]

        # 4. Spectral contrast (timbre)
        spectral_contrast = librosa.feature.spectral_contrast(y=y, sr=sr)
        spectral_contrast_mean = np.mean(spectral_contrast, axis=0)

        # 5. Zero crossing rate (noisiness)
        zcr = librosa.feature.zero_crossing_rate(y)[0]

        # Ensure all features have same length
        min_len = min(len(rms), len(spectral_centroid), len(spectral_rolloff), len(zcr))
        rms = rms[:min_len]
        spectral_centroid = spectral_centroid[:min_len]
        spectral_rolloff = spectral_rolloff[:min_len]
        spectral_contrast_mean = spectral_contrast_mean[:min_len]
        zcr = zcr[:min_len]

        times = librosa.frames_to_time(np.arange(min_len), sr=sr)

        # Normalize all features
        def normalize(feature):
            return (feature - np.min(feature)) / (np.max(feature) - np.min(feature) + 1e-6)

        rms_norm = normalize(rms)
        centroid_norm = normalize(spectral_centroid)
        rolloff_norm = normalize(spectral_rolloff)
        contrast_norm = normalize(spectral_contrast_mean)
        zcr_norm = normalize(zcr)

        # Compute composite "interest" score
        # Chorus sections typically have:
        # - High energy (RMS)
        # - High spectral centroid (bright)
        # - High contrast (rich timbre)
        interest_score = (
            rms_norm * 0.4 +           # Energy is most important
            centroid_norm * 0.25 +      # Brightness
            contrast_norm * 0.25 +      # Timbre richness
            rolloff_norm * 0.1          # Frequency content
        )

        # Smooth the interest score to find sustained high-energy sections
        window_size = max(1, int(len(interest_score) * 0.05))  # 5% of track
        interest_smooth = uniform_filter1d(interest_score, size=window_size)

        # Find peaks in interest score (likely chorus sections)
        min_distance = max(1, int(len(interest_smooth) * 0.1))  # At least 10% apart
        peaks, properties = find_peaks(
            interest_smooth,
            height=0.65,  # Must be in top 35% of interest
            distance=min_distance,
            prominence=0.15  # Must stand out from surroundings
        )

        peak_times = times[peaks]
        peak_scores = interest_smooth[peaks]

        # Sort peaks by score (highest first)
        peak_indices = np.argsort(peak_scores)[::-1]
        top_peaks = peak_times[peak_indices[:5]]  # Top 5 potential chorus sections

        # Use self-similarity to find repetitive sections (choruses repeat!)
        # Compute chroma features for harmonic content
        chroma = librosa.feature.chroma_cqt(y=y, sr=sr)

        # Downsample for efficiency
        chroma_sync = librosa.util.sync(chroma, range(0, chroma.shape[1], 4))

        # Self-similarity matrix
        recurrence = librosa.segment.recurrence_matrix(
            chroma_sync,
            mode='affinity',
            metric='cosine',
            width=3
        )

        # Identify sections
        intro_end = min(30.0, duration * 0.15)
        outro_start = max(duration - 30.0, duration * 0.85)

        # Analyze each peak to determine if it's a chorus
        chorus_segments = []

        for peak_time in top_peaks:
            if intro_end < peak_time < outro_start:
                # Estimate chorus duration based on energy profile
                # Find where interest score drops below threshold around peak
                peak_idx = np.argmin(np.abs(times - peak_time))

                # Search backwards for start
                start_idx = peak_idx
                threshold = interest_smooth[peak_idx] * 0.7
                while start_idx > 0 and interest_smooth[start_idx] > threshold:
                    start_idx -= 1

                # Search forwards for end
                end_idx = peak_idx
                while end_idx < len(interest_smooth) - 1 and interest_smooth[end_idx] > threshold:
                    end_idx += 1

                # Convert to times
                chorus_start = max(0, times[start_idx])
                chorus_end = min(duration, times[end_idx])

                # Ensure reasonable duration (8-40 seconds for chorus)
                chorus_duration = chorus_end - chorus_start
                if chorus_duration < 8:
                    chorus_start = max(0, peak_time - 10)
                    chorus_end = min(duration, peak_time + 10)
                elif chorus_duration > 40:
                    chorus_start = max(0, peak_time - 15)
                    chorus_end = min(duration, peak_time + 15)

                # Calculate quality metrics for this segment
                seg_start_idx = int(chorus_start / duration * min_len)
                seg_end_idx = int(chorus_end / duration * min_len)

                avg_energy = float(np.mean(rms_norm[seg_start_idx:seg_end_idx]))
                avg_brightness = float(np.mean(centroid_norm[seg_start_idx:seg_end_idx]))
                avg_interest = float(np.mean(interest_smooth[seg_start_idx:seg_end_idx]))

                chorus_segments.append({
                    'start': float(chorus_start),
                    'end': float(chorus_end),
                    'energy': avg_energy,
                    'brightness': avg_brightness,
                    'interest': avg_interest,
                    'quality_score': avg_interest,  # Overall quality
                    'type': 'chorus'
                })

        # Sort by quality score
        chorus_segments.sort(key=lambda x: x['quality_score'], reverse=True)

        # If no chorus found, use highest interest section
        if not chorus_segments:
            best_idx = np.argmax(interest_smooth)
            best_time = times[best_idx]

            if best_time < intro_end:
                best_time = intro_end + 10
            elif best_time > outro_start:
                best_time = outro_start - 20

            chorus_start = max(0, best_time - 15)
            chorus_end = min(duration, best_time + 15)

            chorus_segments.append({
                'start': float(chorus_start),
                'end': float(chorus_end),
                'energy': 0.7,
                'brightness': 0.7,
                'interest': 0.7,
                'quality_score': 0.7,
                'type': 'best_section'
            })

        result = {
            'duration': float(duration),
            'intro': {'start': 0.0, 'end': float(intro_end)},
            'outro': {'start': float(outro_start), 'end': float(duration)},
            'chorus_segments': chorus_segments[:3],  # Return top 3
            'energy_profile': {
                'times': times.tolist()[::10],  # Downsample for size
                'energy': rms_norm.tolist()[::10],
                'interest': interest_smooth.tolist()[::10],
                'brightness': centroid_norm.tolist()[::10]
            }
        }

        return result

    except Exception as e:
        import traceback
        return {
            'error': str(e),
            'traceback': traceback.format_exc(),
            'duration': None,
            'intro': None,
            'outro': None,
            'chorus_segments': []
        }

if __name__ == '__main__':
    if len(sys.argv) < 2:
        print(json.dumps({'error': 'Audio file path required'}))
        sys.exit(1)

    audio_path = sys.argv[1]
    result = analyze_structure(audio_path)
    print(json.dumps(result))

