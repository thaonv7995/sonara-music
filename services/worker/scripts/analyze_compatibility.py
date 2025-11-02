#!/usr/bin/env python3
"""
Harmonic Compatibility Calculator
Calculates key and BPM compatibility between tracks using Circle of Fifths
"""

import sys
import json

# Circle of Fifths mapping
CIRCLE_OF_FIFTHS = {
    'C major': 0, 'G major': 1, 'D major': 2, 'A major': 3, 'E major': 4, 'B major': 5,
    'F# major': 6, 'C# major': 7, 'G# major': 8, 'D# major': 9, 'A# major': 10, 'F major': 11,
    'C minor': 12, 'G minor': 13, 'D minor': 14, 'A minor': 15, 'E minor': 16, 'B minor': 17,
    'F# minor': 18, 'C# minor': 19, 'G# minor': 20, 'D# minor': 21, 'A# minor': 22, 'F minor': 23
}

# Relative keys (major and its relative minor)
RELATIVE_KEYS = {
    'C major': 'A minor', 'A minor': 'C major',
    'G major': 'E minor', 'E minor': 'G major',
    'D major': 'B minor', 'B minor': 'D major',
    'A major': 'F# minor', 'F# minor': 'A major',
    'E major': 'C# minor', 'C# minor': 'E major',
    'B major': 'G# minor', 'G# minor': 'B major',
    'F# major': 'D# minor', 'D# minor': 'F# major',
    'C# major': 'A# minor', 'A# minor': 'C# major',
    'G# major': 'F minor', 'F minor': 'G# major',
    'D# major': 'C minor', 'C minor': 'D# major',
    'A# major': 'F minor', 'F minor': 'A# major',
    'F major': 'D minor', 'D minor': 'F major'
}

def key_compatibility(key1, key2):
    """Calculate key compatibility score (0.0 to 1.0)"""
    if key1 == key2:
        return 1.0
    
    # Check if relative keys
    if key1 in RELATIVE_KEYS and RELATIVE_KEYS[key1] == key2:
        return 0.9
    
    # Get circle positions
    pos1 = CIRCLE_OF_FIFTHS.get(key1)
    pos2 = CIRCLE_OF_FIFTHS.get(key2)
    
    if pos1 is None or pos2 is None:
        return 0.3  # Unknown keys, low compatibility
    
    # Calculate distance on circle of fifths (12-tone for majors, 24 for all)
    # Separate major and minor circles
    if 'major' in key1 and 'major' in key2:
        circle_distance = min(abs(pos1 - pos2), 12 - abs(pos1 - pos2))
    elif 'minor' in key1 and 'minor' in key2:
        pos1_minor = pos1 - 12
        pos2_minor = pos2 - 12
        circle_distance = min(abs(pos1_minor - pos2_minor), 12 - abs(pos1_minor - pos2_minor))
    else:
        # Mixed major/minor - more complex
        return 0.5
    
    # Convert distance to compatibility score
    if circle_distance == 0:
        return 1.0
    elif circle_distance == 1:
        return 0.8  # Closely related
    elif circle_distance == 2:
        return 0.6  # Moderately related
    elif circle_distance == 3:
        return 0.4  # Distant
    else:
        return 0.2  # Not compatible

def bpm_compatibility(bpm1, bpm2, threshold=5):
    """Calculate BPM compatibility score (0.0 to 1.0)"""
    if bpm1 is None or bpm2 is None:
        return 0.5
    
    bpm_diff = abs(bpm1 - bpm2)
    
    if bpm_diff == 0:
        return 1.0
    elif bpm_diff <= threshold:
        return 1.0 - (bpm_diff / threshold) * 0.2  # Max 20% penalty
    else:
        # Can still mix with time-stretching, but lower score
        return max(0.3, 1.0 - (bpm_diff / 20) * 0.7)

def calculate_compatibility(tracks_data):
    """Calculate compatibility matrix for multiple tracks"""
    n = len(tracks_data)
    key_matrix = [[0.0] * n for _ in range(n)]
    bpm_matrix = [[0.0] * n for _ in range(n)]
    overall_matrix = [[0.0] * n for _ in range(n)]
    
    for i in range(n):
        for j in range(n):
            if i == j:
                key_matrix[i][j] = 1.0
                bpm_matrix[i][j] = 1.0
                overall_matrix[i][j] = 1.0
            else:
                track1 = tracks_data[i]
                track2 = tracks_data[j]
                
                key_comp = key_compatibility(
                    track1.get('key', 'Unknown'),
                    track2.get('key', 'Unknown')
                )
                bpm_comp = bpm_compatibility(
                    track1.get('bpm'),
                    track2.get('bpm')
                )
                
                key_matrix[i][j] = key_comp
                bpm_matrix[i][j] = bpm_comp
                overall_matrix[i][j] = (key_comp * 0.6 + bpm_comp * 0.4)  # Weighted average
    
    return {
        'key_compatibility': key_matrix,
        'bpm_compatibility': bpm_matrix,
        'overall_compatibility': overall_matrix
    }

if __name__ == '__main__':
    if len(sys.argv) < 2:
        print(json.dumps({'error': 'Tracks data JSON required'}))
        sys.exit(1)
    
    tracks_json = sys.argv[1]
    tracks_data = json.loads(tracks_json)
    
    result = calculate_compatibility(tracks_data)
    print(json.dumps(result))

