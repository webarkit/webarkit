#!/usr/bin/env bash
#
#  2026-12-27-321-session.sh
#  webarkit
#
#  This file is part of webarkit.
#
#  SPDX-License-Identifier: LGPL-3.0-or-later
#
#  This program is free software: you can redistribute it and/or modify
#  it under the terms of the GNU Lesser General Public License as published by
#  the Free Software Foundation, either version 3 of the License, or
#  (at your option) any later version.
#
#  This program is distributed in the hope that it will be useful,
#  but WITHOUT ANY WARRANTY; without even the implied warranty of
#  MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
#  GNU Lesser General Public License for more details.
#
#  You should have received a copy of the GNU Lesser General Public License
#  along with this program.  If not, see <http://www.gnu.org/licenses/>.
#
#  Copyright 2026 WebARKit.
#
#  Author(s): Walter Perdan @kalwalt https://github.com/kalwalt
#
# M18's tablet session (#321), the one command. It finds the node that .nvmrc pins, refuses any
# other, and hands over to 2026-12-27-321-session.mjs, whose head says what happens then:
#
#     bash docs/benchmarks/2026-12-27-321-session.sh <output folder> [preflight|prova|stato] [--dry-run] [--serve <checkout>]
#
# The node is looked for in $M18_NODE, on the PATH, and where nvm keeps its versions.

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
want="v$(tr -d 'v[:space:]' <"$here/../../.nvmrc")"
nvm_home="${NVM_HOME:+$(cygpath -u "$NVM_HOME" 2>/dev/null || echo "$NVM_HOME")}"
for node in "${M18_NODE:-node}" node "$nvm_home/$want/node.exe" "${NVM_DIR:-}/versions/node/$want/bin/node"; do
    [ "$("$node" --version 2>/dev/null | tr -d '\r')" = "$want" ] || continue
    script="$here/2026-12-27-321-session.mjs"
    exec "$node" "$(cygpath -m "$script" 2>/dev/null || echo "$script")" "$@"
done
echo "STOP: serve node $want, quello di .nvmrc, e non si trova. Scrivi: nvm install ${want#v}, poi: nvm use ${want#v}, e ridai lo stesso comando."
exit 1
