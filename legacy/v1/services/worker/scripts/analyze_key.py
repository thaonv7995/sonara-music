#!/usr/bin/env python3
"""
Key Detection using keyfinder and librosa
Detects musical key signature (e.g., "C major", "A minor")
"""

import sys
import json
import librosa
import numpy as np

def analyze_key(audio_path):
    """Detect key signature from audio file"""
    try:
        # Load audio file
        y, sr = librosa.load(audio_path, sr=22050, duration=60)  # Use first 60 seconds for speed
        
        # Extract chroma features
        chroma = librosa.feature.chroma_stft(y=y, sr=sr)
        chroma_mean = np.mean(chroma, axis=1)
        
        # Try to use keyfinder for key detection (if available)
        key_name = 'Unknown'
        confidence = 0.5
        
        try:
            from keyfinder import Tonal_Fragment
            tonal_fragment = Tonal_Fragment(chroma_mean, 0)
            key_index = tonal_fragment.key()
            
            # Map key index to key name
            keys = [
                'C major', 'C# major', 'D major', 'D# major', 'E major', 'F major',
                'F# major', 'G major', 'G# major', 'A major', 'A# major', 'B major',
                'C minor', 'C# minor', 'D minor', 'D# minor', 'E minor', 'F minor',
                'F# minor', 'G minor', 'G# minor', 'A minor', 'A# minor', 'B minor'
            ]
            
            key_name = keys[key_index] if 0 <= key_index < len(keys) else 'Unknown'
            
            # Calculate confidence based on chroma strength
            chroma_strength = np.max(chroma_mean)
            confidence = float(min(1.0, chroma_strength * 2.0))
            
        except ImportError:
            # keyfinder not installed, use librosa fallback
            pass
        except Exception:
            # Other error, use librosa fallback
            pass
        
        # Alternative: Use librosa's key detection as fallback
        if key_name == 'Unknown':
            try:
                from librosa.key import estimate_key
                key_librosa = estimate_key(y=y, sr=sr)
                key_name = key_librosa
                confidence = 0.7
            except:
                pass
        
        # Calculate chroma strength for confidence if not set
        if confidence == 0.5:
            chroma_strength = np.max(chroma_mean)
            confidence = float(min(1.0, chroma_strength * 2.0))
        
        result = {
            'key': key_name,
            'confidence': float(confidence),
            'chroma_strength': float(np.max(chroma_mean))
        }
        
        return result
        
    except Exception as e:
        return {
            'error': str(e),
            'key': 'Unknown',
            'confidence': 0.0
        }

if __name__ == '__main__':
    if len(sys.argv) < 2:
        print(json.dumps({'error': 'Audio file path required'}))
        sys.exit(1)
    
    audio_path = sys.argv[1]
    result = analyze_key(audio_path)
    print(json.dumps(result))
