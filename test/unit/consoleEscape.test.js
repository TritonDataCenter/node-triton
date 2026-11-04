/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/*
 * Copyright 2026 Edgecast Cloud LLC.
 */

/*
 * Unit tests for Ctrl-] detection in `triton instance console`.
 */

var test = require('tap').test;

var splitAtEscape = require('../../lib/do_instance/do_console')._splitAtEscape;


test('splitAtEscape', function (t) {
    var cases = [
        ['abc', 'abc', false],
        ['\x1d', '', true],
        ['ls -l\r\x1d', 'ls -l\r', true],
        ['ab\x1dcd', 'ab', true],
        ['', '', false]
    ];

    cases.forEach(function (c) {
        var res = splitAtEscape(new Buffer(c[0], 'binary'));

        t.equal(res.data.toString('binary'), c[1],
            JSON.stringify(c[0]) + ' data');
        t.equal(res.escaped, c[2], JSON.stringify(c[0]) + ' escaped');
    });
    t.end();
});
