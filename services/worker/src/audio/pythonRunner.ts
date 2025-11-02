/**
 * Python script runner utilities
 * Executes Python scripts and parses JSON responses
 */

import { spawn } from 'child_process';
import { existsSync } from 'fs';
import { logger } from '../logger.js';
import * as path from 'path';

const PYTHON_SCRIPTS_DIR = '/app/scripts'; // In Docker container
const PYTHON_SCRIPTS_DIR_DEV = path.join(process.cwd(), 'services/worker/scripts'); // Local dev

function getScriptPath(scriptName: string): string {
  // Try Docker path first, then dev path
  const dockerPath = path.join(PYTHON_SCRIPTS_DIR, scriptName);
  const devPath = path.join(PYTHON_SCRIPTS_DIR_DEV, scriptName);
  
  // In Docker, always use /app/scripts
  if (process.env.NODE_ENV === 'production' || !existsSync(devPath)) {
    return dockerPath;
  }
  return devPath;
}

export interface PythonResult<T = any> {
  success: boolean;
  data?: T;
  error?: string;
}

export async function runPythonScript<T = any>(
  scriptName: string,
  args: string[],
  timeoutMs = 300000 // 5 minutes default
): Promise<PythonResult<T>> {
  const scriptPath = getScriptPath(scriptName);
  
  return new Promise((resolve) => {
    const pythonProcess = spawn('python3', [scriptPath, ...args], {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, PYTHONUNBUFFERED: '1' }
    });
    
    let stdout = '';
    let stderr = '';
    
    pythonProcess.stdout.on('data', (data: Buffer) => {
      stdout += data.toString();
    });
    
    pythonProcess.stderr.on('data', (data: Buffer) => {
      stderr += data.toString();
    });
    
    const timeout = setTimeout(() => {
      pythonProcess.kill('SIGTERM');
      resolve({
        success: false,
        error: `Python script timeout after ${timeoutMs}ms`
      });
    }, timeoutMs);
    
    pythonProcess.on('close', (code: number | null) => {
      clearTimeout(timeout);
      
      if (code !== 0) {
        logger.warn({ scriptName, code, stderr }, 'Python script failed');
        resolve({
          success: false,
          error: stderr || `Python script exited with code ${code}`
        });
        return;
      }
      
      try {
        const result = JSON.parse(stdout.trim());
        
        if (result.error) {
          resolve({
            success: false,
            error: result.error
          });
        } else {
          resolve({
            success: true,
            data: result
          });
        }
      } catch (parseError) {
        logger.error({ scriptName, stdout, stderr }, 'Failed to parse Python script output');
        resolve({
          success: false,
          error: `Failed to parse Python output: ${parseError}`
        });
      }
    });
    
    pythonProcess.on('error', (error: Error) => {
      clearTimeout(timeout);
      logger.error({ scriptName, error }, 'Failed to spawn Python script');
      resolve({
        success: false,
        error: `Failed to spawn Python: ${error.message}`
      });
    });
  });
}

