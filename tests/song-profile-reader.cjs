'use strict';

const Module = require('node:module');
const load = Module._load;
Module._load = function (request, parent, main) {
  if (request === 'electron') return {
    app: { getPath(name) { if (name !== 'userData') throw new Error('Unexpected app path'); return process.env.FICTIONAL_PROFILE; } },
    dialog: { showOpenDialog: async () => ({ canceled: false, filePaths: [process.env.FICTIONAL_BACKUP] }) },
  };
  return load.call(this, request, parent, main);
};
const songs = require(process.env.SONGS_MODULE);
const operation = process.env.FICTIONAL_BACKUP ? songs.stageSongs({}, 'restore') : songs.getSongs();
operation.then((value) => console.log(JSON.stringify(value))).catch((error) => {
  console.error(error.message); process.exitCode = 1;
});
