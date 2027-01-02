@echo off
setlocal
cd /d "%~dp0"
docker compose config -q || exit /b 1
docker compose up -d --build --no-deps --wait --wait-timeout 180 extensions web || exit /b 1
docker compose up -d --no-deps --force-recreate nginx || exit /b 1
docker compose exec -T nginx nginx -t || exit /b 1
curl.exe --fail --silent --show-error --retry 8 --retry-connrefused --retry-delay 2 http://localhost/services/extensions/health || exit /b 1
echo.
echo Open https://yunlongliu.tech/services/extensions/
echo The following private password is for the owner only. Do not share it.
docker compose exec -T extensions python -c "import os,pathlib; print('Using EXTENSIONS_PASSWORD from the host.' if os.environ.get('EXTENSIONS_PASSWORD') else pathlib.Path('/data/owner-key').read_text().strip())"
exit /b %errorlevel%
