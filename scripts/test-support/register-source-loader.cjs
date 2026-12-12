'use strict';

const path = require('node:path');

global.__require ||= moduleId => require(path.resolve(__dirname, '..', '..', moduleId));
