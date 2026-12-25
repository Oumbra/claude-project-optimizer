# Lance la desinstallation (Windows). Les options sont transmises :
#   powershell -ExecutionPolicy Bypass -File uninstall.ps1 --help
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
	[Console]::Error.WriteLine('Node.js 18 ou plus recent est requis : https://nodejs.org')
	exit 1
}
$version = [string](& node --version)
if ([int]($version.TrimStart('v').Split('.')[0]) -lt 18) {
	[Console]::Error.WriteLine("Node.js 18 ou plus recent est requis (trouve : $version) : https://nodejs.org")
	exit 1
}
# Depuis une session PowerShell, "a,b" arrive en tableau : le reunir.
$options = @(foreach ($a in $args) { if ($a -is [array]) { $a -join ',' } else { $a } })
& node (Join-Path $PSScriptRoot 'uninstall.mjs') @options
exit $LASTEXITCODE
