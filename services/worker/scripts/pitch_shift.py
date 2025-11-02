#!/usr/bin/env python3
"""
Pitch-shifting using librosa
Preserves tempo while changing pitch
"""

import sys
import json
import librosa
import soundfile as sf

def pitch_shift(input_path, output_path, semitones):
    """
    Pitch-shift audio file
    
    Args:
        input_path: Input audio file path
        output_path: Output audio file path
        semitones: Number of semitones to shift (positive = higher, negative = lower)
    """
    try:
        # Load audio
        y, sr = librosa.load(input_path, sr=None)
        
        # Pitch-shift using phase vocoder (high quality)
        y_shifted = librosa.effects.pitch_shift(y, sr=sr, n_steps=semitones)
        
        # Save output
        sf.write(output_path, y_shifted, sr)
        
        # Calculate key change
        original_duration = librosa.get_duration(y=y, sr=sr)
        
        result = {
            'success': True,
            'semitones': float(semitones),
            'duration': float(original_duration),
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
        print(json.dumps({'error': 'Usage: pitch_shift.py <input> <output> <semitones>'}))
        sys.exit(1)
    
    input_path = sys.argv[1]
    output_path = sys.argv[2]
    semitones = float(sys.argv[3])
    
    result = pitch_shift(input_path, output_path, semitones)
    print(json.dumps(result))

