// Nest passes this environment to every API process started by its watcher.
process.env.NODE_ENV = 'development';
process.argv.splice(2, 0, 'start', '--watch');
require('@nestjs/cli/bin/nest.js');
