#!/usr/bin/env python3
"""
Beat Tracking using librosa
Detects beat positions with sub-sample precision
"""

import sys
import json
import librosa
import numpy as np

def analyze_beats(audio_path):
    """Detect beat positions from audio file"""
    try:
        # Load audio file
        y, sr = librosa.load(audio_path, sr=None)
        
        # Track beats
        tempo, beats = librosa.beat.beat_track(y=y, sr=sr, units='time')
        
        # Get beat frames for more precision
        beats_frames = librosa.beat.beat_track(y=y, sr=sr, units='frames')[1]
        
        # Convert to time
        beats_time = librosa.frames_to_time(beats_frames, sr=sr)
        
        # Calculate beat strength (onset strength at beat locations)
        onset_frames = librosa.onset.onset_detect(y=y, sr=sr, units='frames')
        onset_times = librosa.frames_to_time(onset_frames, sr=sr)
        onset_strength = librosa.onset.onset_strength(y=y, sr=sr)
        
        beat_strengths = []
        for beat_time in beats_time:
            # Find closest onset frame
            beat_frame = librosa.time_to_frames(beat_time, sr=sr)
            if beat_frame < len(onset_strength):
                beat_strengths.append(float(onset_strength[beat_frame]))
            else:
                beat_strengths.append(0.5)
        
        result = {
            'bpm': float(tempo),
            'beat_positions': beats_time.tolist(),
            'beat_strengths': beat_strengths,
            'sample_rate': int(sr),
            'duration': float(librosa.get_duration(y=y, sr=sr))
        }
        
        return result
        
    except Exception as e:
        return {
            'error': str(e),
            'bpm': None,
            'beat_positions': [],
            'beat_strengths': []
        }

if __name__ == '__main__':
    if len(sys.argv) < 2:
        print(json.dumps({'error': 'Audio file path required'}))
        sys.exit(1)
    
    audio_path = sys.argv[1]
    result = analyze_beats(audio_path)
    print(json.dumps(result))

