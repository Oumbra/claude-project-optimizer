#!/usr/bin/env bash
# Lance la désinstallation (Linux, macOS). Les options sont transmises : ./uninstall.sh --help
if ! command -v node >/dev/null 2>&1; then
	echo "Node.js 18 ou plus récent est requis : https://nodejs.org" >&2
	exit 1
fi
if ! node -e 'process.exit(parseInt(process.versions.node, 10) >= 18 ? 0 : 1)'; then
	echo "Node.js 18 ou plus récent est requis (trouvé : $(node --version)) : https://nodejs.org" >&2
	exit 1
fi
exec node "$(dirname "$0")/uninstall.mjs" "$@"
