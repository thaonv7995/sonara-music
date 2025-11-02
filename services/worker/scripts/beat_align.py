#!/usr/bin/env python3
"""
Beat Alignment
Aligns beat positions between two audio segments
"""

import sys
import json
import librosa
import numpy as np

def calculate_beat_alignment(audio_path, reference_beats):
    """
    Calculate alignment offset to match beats with reference
    
    Args:
        audio_path: Audio file to align
        reference_beats: Reference beat positions (array of times in seconds)
    
    Returns:
        Alignment offset in seconds and aligned beat positions
    """
    try:
        # Load audio
        y, sr = librosa.load(audio_path, sr=None)
        
        # Detect beats in audio
        tempo, beats = librosa.beat.beat_track(y=y, sr=sr, units='time')
        beats_array = beats.tolist()
        
        if len(beats_array) == 0 or len(reference_beats) == 0:
            return {
                'offset': 0.0,
                'aligned_beats': beats_array,
                'original_beats': beats_array
            }
        
        # Find best alignment by minimizing distance between first few beats
        num_beats_to_match = min(4, len(beats_array), len(reference_beats))
        
        best_offset = 0.0
        min_distance = float('inf')
        
        # Try different offsets (within reasonable range: -2 to +2 seconds)
        for offset in np.arange(-2.0, 2.0, 0.01):
            offset_beats = [b + offset for b in beats_array[:num_beats_to_match]]
            distance = sum(abs(offset_beats[i] - reference_beats[i]) 
                          for i in range(min(len(offset_beats), len(reference_beats))))
            
            if distance < min_distance:
                min_distance = distance
                best_offset = offset
        
        # Apply offset to all beats
        aligned_beats = [b + best_offset for b in beats_array]
        
        result = {
            'offset': float(best_offset),
            'aligned_beats': aligned_beats,
            'original_beats': beats_array,
            'bpm': float(tempo)
        }
        
        return result
        
    except Exception as e:
        return {
            'error': str(e),
            'offset': 0.0,
            'aligned_beats': [],
            'original_beats': []
        }

if __name__ == '__main__':
    if len(sys.argv) < 3:
        print(json.dumps({'error': 'Usage: beat_align.py <audio_path> <reference_beats_json>'}))
        sys.exit(1)
    
    audio_path = sys.argv[1]
    reference_beats_json = sys.argv[2]
    reference_beats = json.loads(reference_beats_json)
    
    result = calculate_beat_alignment(audio_path, reference_beats)
    print(json.dumps(result))

