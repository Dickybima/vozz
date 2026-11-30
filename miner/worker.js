/*
 * VOZZ mining worker. One per CPU thread, started by miner/miner.js.
 *
 * in:  { type: "job", id, challenge, miner, target }  start (or replace) the search
 *      { type: "stop" }                                stop searching
 * out: { type: "progress", id, hashes }                hashes done since the last report
 *      { type: "found", id, nonce }                    a nonce that meets the target
 */
importScripts("keccak-miner.js");

var job = null, jobId = 0, running = false, gen = 0;
var CHUNK = 4096;

function loop(g) {
  if (!running || !job || g !== gen) return;
  var started = Date.now(), before = job.hashes, nonce = null;
  while (Date.now() - started < 200) { // stay responsive to new jobs
    nonce = job.next(CHUNK);
    if (nonce) break;
  }
  postMessage({ type: "progress", id: jobId, hashes: job.hashes - before });
  if (nonce) postMessage({ type: "found", id: jobId, nonce: nonce });
  setTimeout(loop, 0, g);
}

onmessage = function (e) {
  var m = e.data;
  if (m.type === "job") {
    var prefix = new Uint8Array(24);
    crypto.getRandomValues(prefix);
    job = VozzKeccak.createJob(m.challenge, m.miner, m.target, prefix);
    jobId = m.id;
    if (!running) { running = true; loop(++gen); }
  } else if (m.type === "stop") {
    running = false;
    job = null;
    gen++;
  }
};
