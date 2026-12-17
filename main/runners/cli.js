const { spawn } = require('child_process');

function runCli(command, args, cwd, onChunk) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd,
      env: { ...process.env },
      shell: process.platform === 'win32',
    });

    let output = '';
    let buffer = '';

    const feed = (data) => {
      buffer += data;
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop();
      for (const line of lines) {
        if (line.trim()) {
          output += line + '\n';
          onChunk(line);
        }
      }
    };

    child.stdout.on('data', (d) => feed(d.toString()));
    child.stderr.on('data', (d) => feed(d.toString()));

    child.on('error', (err) => {
      reject(new Error(
        `Impossible de lancer « ${command} ». Vérifie qu'il est installé et accessible dans le PATH. (${err.message})`
      ));
    });

    child.on('close', (code) => {
      if (buffer.trim()) {
        output += buffer + '\n';
        onChunk(buffer);
      }
      if (code === 0) {
        resolve({ output, code });
      } else {
        reject(new Error(`${command} a quitté avec le code ${code}.\n${output.slice(-2000)}`));
      }
    });
  });
}

module.exports = { runCli };
