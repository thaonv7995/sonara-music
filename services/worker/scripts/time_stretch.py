#!/usr/bin/env python3
"""
Time-stretching using librosa
Preserves pitch while changing tempo
"""

import sys
import json
import librosa
import soundfile as sf
import numpy as np

def time_stretch(input_path, output_path, stretch_ratio):
    """
    Time-stretch audio file
    
    Args:
        input_path: Input audio file path
        output_path: Output audio file path
        stretch_ratio: Ratio > 1.0 slows down, < 1.0 speeds up
    """
    try:
        # Load audio
        y, sr = librosa.load(input_path, sr=None)
        
        # Time-stretch using phase vocoder (high quality)
        y_stretched = librosa.effects.time_stretch(y, rate=stretch_ratio)
        
        # Save output
        sf.write(output_path, y_stretched, sr)
        
        # Calculate new duration
        original_duration = librosa.get_duration(y=y, sr=sr)
        new_duration = original_duration * stretch_ratio
        
        result = {
            'success': True,
            'original_duration': float(original_duration),
            'new_duration': float(new_duration),
            'stretch_ratio': float(stretch_ratio),
            'output_path': output_path
        }
        
        return result
        
    except Exception as e:
        return {
            'success': False,
            'error': str(e)
        }

if __name__ == '__main__':
    if len(sys.argv) < 4:
        print(json.dumps({'error': 'Usage: time_stretch.py <input> <output> <stretch_ratio>'}))
        sys.exit(1)
    
    input_path = sys.argv[1]
    output_path = sys.argv[2]
    stretch_ratio = float(sys.argv[3])
    
    result = time_stretch(input_path, output_path, stretch_ratio)
    print(json.dumps(result))

