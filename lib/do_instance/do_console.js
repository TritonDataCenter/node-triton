/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/*
 * Copyright 2026 Edgecast Cloud LLC.
 *
 * `triton instance console ...`
 */

var tty = require('tty');

var common = require('../common');
var errors = require('../errors');

// Ctrl-], the same escape vmadm console uses.
var ESCAPE = 0x1d;

// Close reasons from CloudAPI that mean the console went away normally.
var NORMAL_CLOSE_REASONS = ['console closed'];

/*
 * Returns {data, escaped}: the bytes before the first escape character, and
 * whether one was found.
 */
function splitAtEscape(buf) {
    var idx = buf.indexOf(ESCAPE);

    if (idx === -1) {
        return {data: buf, escaped: false};
    }
    return {data: buf.slice(0, idx), escaped: true};
}

function do_console(subcmd, opts, args, callback) {
    if (opts.help) {
        this.do_help('help', {}, [subcmd], callback);
        return;
    } else if (args.length !== 1) {
        callback(new errors.UsageError('incorrect number of args'));
        return;
    }

    var id = args[0];
    var log = this.top.log;
    var tritonapi = this.top.tritonapi;

    common.cliSetupTritonApi({cli: this.top}, function onSetup(setupErr) {
        if (setupErr) {
            callback(setupErr);
            return;
        }

        log.trace({id: id}, 'connecting to instance console');
        tritonapi.getInstanceConsole(id, function onConsole(err, shed) {
            if (err) {
                callback(err);
                return;
            }
            runSession(shed, log, callback);
        });
    });
}

function runSession(shed, log, callback) {
    var done = false;
    var isTty = tty.isatty(process.stdin.fd);
    var stdinWasRaw = false;

    function finish(err, message) {
        if (done) {
            return;
        }
        done = true;

        process.stdin.removeListener('data', onStdin);
        process.removeListener('SIGINT', onSignal);
        process.removeListener('SIGTERM', onSignal);
        if (isTty) {
            process.stdin.setRawMode(stdinWasRaw);
        }
        process.stdin.pause();

        try {
            shed.end();
        } catch (_ex) {
            shed.destroy();
        }

        if (message) {
            process.stderr.write('\r\n[' + message + ']\r\n');
        }
        log.trace({err: err}, 'console session finished');
        callback(err);
    }

    function onStdin(buf) {
        var split = splitAtEscape(buf);

        if (split.data.length > 0) {
            shed.send(split.data);
        }
        if (split.escaped) {
            finish(null, 'Disconnected');
        }
    }

    function onSignal() {
        finish(null, 'Interrupted');
    }

    shed.on('binary', function onBinary(data) {
        process.stdout.write(data);
    });
    shed.on('text', function onText(text) {
        process.stdout.write(text);
    });
    shed.on('connectionReset', function onReset() {
        finish(new errors.TritonError('console connection reset'));
    });
    shed.on('error', function onError(shedErr) {
        finish(new errors.TritonError(shedErr, 'console connection error'));
    });
    shed.on('end', function onEnd(_code, reason) {
        if (!reason || NORMAL_CLOSE_REASONS.indexOf(reason) !== -1) {
            finish(null, 'Console closed');
        } else {
            finish(new errors.TritonError('console closed: ' + reason));
        }
    });

    process.on('SIGINT', onSignal);
    process.on('SIGTERM', onSignal);

    if (isTty) {
        stdinWasRaw = process.stdin.isRaw;
        process.stdin.setRawMode(true);
    }
    process.stdin.on('data', onStdin);
    process.stdin.resume();

    process.stderr.write('[Connected to console. Press Ctrl-] to ' +
        'disconnect.]\r\n');
}

do_console.options = [
    {
        names: ['help', 'h'],
        type: 'bool',
        help: 'Show this help.'
    }
];

do_console.synopses = ['{{name}} console [OPTIONS] INST'];
do_console.help = [
    'Connect to the console of an instance.',
    '',
    '{{usage}}',
    '',
    '{{options}}',
    'Connects to the serial console of KVM and bhyve instances, or the zone',
    'console of SmartOS and LX instances. Docker containers are not',
    'supported. Only one console session per instance can be open at a time.',
    '',
    'Press Ctrl-] to disconnect.',
    '',
    'Where INST is an instance name, id, or short id.'
].join('\n');

do_console.completionArgtypes = ['tritoninstance', 'none'];

do_console._splitAtEscape = splitAtEscape;

module.exports = do_console;
