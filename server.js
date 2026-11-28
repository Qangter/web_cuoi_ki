const express = require("express");
const path = require("node:path");
const api = require("./backend/src/server");

const site = express();
site.disable("x-powered-by");
site.use(api);
site.use(express.static(path.join(__dirname, "frontend")));
api.listenWithDatabase(site);
