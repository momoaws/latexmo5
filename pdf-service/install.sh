#!/usr/bin/env bash
# Sets up the PDF service on a fresh Ubuntu 24.04 or 26.04 server, or brings an existing one up to date.
#
#   sudo ./install.sh pdf.example.org
#
# The name must already lead to this server. Settings can be given as variables:
#   ORIGINS       addresses of the studio, separated by spaces
#   TEX_PACKAGES  other TeX Live packages than the complete selection below
#   TEX_YEARS     further TeX Live versions for projects that must stay as they are, such as
#                 "2026 2024". Each takes about 5 GB of disk and a long download.
#   COMPILERS     programs to test at the end, when TEX_PACKAGES leaves some out
set -euo pipefail

host=${1:-}
if [[ ! $host =~ ^[A-Za-z0-9.-]+\.[A-Za-z0-9-]+$ ]]; then
  echo "Usage: sudo ./install.sh <name of this server, such as pdf.example.org>" >&2
  exit 1
fi
if [[ $EUID -ne 0 ]]; then
  echo "Please run this with sudo." >&2
  exit 1
fi
cd "$(dirname "$0")"

origins=${ORIGINS:-https://latexmo5.lovable.app}
fonts=/var/cache/latex-pdf
packages=${TEX_PACKAGES:-latexmk biber cm-super lmodern ghostscript
  texlive-latex-extra texlive-fonts-extra texlive-science texlive-bibtex-extra
  texlive-publishers texlive-humanities texlive-pictures texlive-pstricks texlive-luatex
  texlive-xetex texlive-extra-utils texlive-font-utils texlive-games texlive-music
  texlive-lang-all fonts-liberation fonts-dejavu fonts-noto-core fonts-noto-cjk}

compilers=${COMPILERS:-pdflatex xelatex lualatex}

echo "== Installing programs (the first time this takes a while)"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
# shellcheck disable=SC2086 # the list is meant to be split
apt-get install -yq --no-install-recommends \
  python3 python3-seccomp bubblewrap util-linux caddy ufw unattended-upgrades fontconfig \
  curl perl gpg python3-pygments latexdiff inkscape r-cran-knitr $packages

echo "== Security updates on their own, with a restart at 4 at night when one is needed"
cat > /etc/apt/apt.conf.d/52latex-pdf <<'EOF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
Unattended-Upgrade::Automatic-Reboot "true";
Unattended-Upgrade::Automatic-Reboot-Time "04:00";
EOF

echo "== Firewall: only SSH and the web"
# Every port SSH is set to, and those of the sessions open right now: nobody gets locked out.
ssh_ports() {
  sshd -T 2>/dev/null | awk '$1 == "port" { print $2 }' || true
  ss -tnpH state established 2>/dev/null | awk '/"sshd/ { sub(/.*:/, "", $3); print $3 }' || true
}
for port in $(ssh_ports | sort -u | grep . || echo 22); do ufw allow "$port/tcp" >/dev/null; done
ufw allow 80/tcp >/dev/null
ufw allow 443 >/dev/null
ufw --force enable >/dev/null

echo "== The service"
id latex-pdf &>/dev/null || useradd --system --home-dir /nonexistent --shell /usr/sbin/nologin latex-pdf
# Ubuntu forbids programs without root rights to build sandboxes of their own. This service
# depends on them, and nothing else runs on this server.
if [[ -e /proc/sys/kernel/apparmor_restrict_unprivileged_userns ]]; then
  echo "kernel.apparmor_restrict_unprivileged_userns = 0" > /etc/sysctl.d/60-latex-pdf.conf
  sysctl -q -p /etc/sysctl.d/60-latex-pdf.conf
fi
install -d -m 755 /opt/latex-pdf
install -m 644 server.py /opt/latex-pdf/server.py
install -m 644 latex-pdf.service /etc/systemd/system/latex-pdf.service
printf 'ORIGINS="%s"\nFONT_CACHE=%s\n' "$origins" "$fonts" > /etc/latex-pdf.env

for year in ${TEX_YEARS:-}; do
  [[ $year =~ ^20[0-9][0-9]$ ]] || { echo "TEX_YEARS: $year is not a year" >&2; exit 1; }
  tree=/opt/texlive/$year
  [[ -e $tree/.complete ]] && continue
  echo "== TeX Live $year (this can take an hour)"
  # Finished years lie in the archive; the current one is on the normal servers.
  source=https://ftp.math.utah.edu/pub/tex/historic/systems/texlive/$year/tlnet-final
  curl -fsI "$source/install-tl-unx.tar.gz" >/dev/null || source=https://mirror.ctan.org/systems/texlive/tlnet
  setup=$(mktemp -d)
  curl -fsSL "$source/install-tl-unx.tar.gz" | tar xz -C "$setup" --strip-components=1 --no-same-owner
  if ! grep -q "version $year" "$setup/release-texlive.txt"; then
    echo "TeX Live $year is not available." >&2
    exit 1
  fi
  cat > "$setup/profile" <<EOF
selected_scheme ${TEX_SCHEME:-scheme-full}
TEXDIR $tree
TEXMFLOCAL $tree/texmf-local
TEXMFSYSCONFIG $tree/texmf-config
TEXMFSYSVAR $tree/texmf-var
instopt_adjustpath 0
tlpdbopt_autobackup 0
tlpdbopt_install_docfiles 0
tlpdbopt_install_srcfiles 0
EOF
  rm -rf "$tree"
  TEXLIVE_INSTALL_ENV_NOCHECK=1 perl "$setup/install-tl" --no-interaction --profile="$setup/profile" --repository="$source"
  touch "$tree/.complete"
  rm -rf "$setup"
done

echo "== Preparing the fonts for LuaLaTeX"
fc-cache -s
rm -rf "$fonts"
for tree in system /opt/texlive/20[0-9][0-9]; do
  path=/usr/bin:/bin
  [[ $tree == system ]] || path=$tree/bin/$(uname -m)-linux:$path
  target=$fonts/${tree##*/}
  [[ $tree == system || -e $tree/.complete ]] || continue
  install -d -m 755 "$fonts"
  install -d -m 755 -o latex-pdf "$target"
  if PATH=$path command -v luaotfload-tool >/dev/null; then
    runuser -u latex-pdf -- env PATH="$path" HOME="$target" TEXMFCACHE="$target" \
      TEXMFVAR="$target" luaotfload-tool --update --quiet
  fi
done
chown -R root:root "$fonts"
chmod -R a+rX "$fonts"

echo "== Web address with HTTPS"
cat > /etc/caddy/Caddyfile <<EOF
$host {
	request_body {
		max_size 52MB
	}
	reverse_proxy 127.0.0.1:8090 {
		transport http {
			response_header_timeout 6m
		}
	}
}
EOF
systemctl daemon-reload
systemctl enable -q latex-pdf caddy
systemctl restart latex-pdf caddy

echo "== Making test PDFs"
for _ in $(seq 30); do curl -fs http://127.0.0.1:8090/health >/dev/null && break; sleep 1; done
test_pdf() {
  local document='\\documentclass{article}\\begin{document}It works.\\end{document}'
  curl -sS -m 150 -H "Origin: ${origins%% *}" -H "Content-Type: application/json" \
    -d "{\"compiler\":\"$1\",\"resources\":[{\"main\":true,\"content\":\"$document\"}]}" "$2" 2>/dev/null |
    head -c 5
}
for compiler in $compilers; do
  if [[ $(test_pdf "$compiler" http://127.0.0.1:8090/builds/sync) != "%PDF-" ]]; then
    echo "The service made no PDF with $compiler. Its messages: journalctl -u latex-pdf -n 30" >&2
    exit 1
  fi
done
echo "The service works on this server."
for _ in $(seq 12); do
  if [[ $(test_pdf pdflatex "https://$host/builds/sync") == "%PDF-" ]]; then
    echo "It also answers at https://$host. All done."
    exit 0
  fi
  sleep 5
done
echo "https://$host does not answer yet. Does the name lead to this server?" >&2
echo "Messages about the certificate: journalctl -u caddy -n 30" >&2
exit 1
