#!/bin/bash
# Reda (ou une autre personne) connecte SON compte Claude, une seule fois.
# C'est Claude Code qui ouvre la page d'Anthropic : l'atelier ne voit rien passer.
#   bash scripts/connecter-claude.sh           se connecter
#   bash scripts/connecter-claude.sh sortir    se déconnecter
set -e
umask 077
QUI=reda
export CLAUDE_CONFIG_DIR="$HOME/claude-comptes/$QUI"
mkdir -p "$CLAUDE_CONFIG_DIR"
unset ANTHROPIC_API_KEY ANTHROPIC_AUTH_TOKEN CLAUDE_CODE_OAUTH_TOKEN
if [ "$1" = sortir ]; then exec "$HOME/.local/bin/claude" auth logout; fi
echo "Ouvre l'adresse ci-dessous dans une fenêtre PRIVÉE du navigateur,"
echo "pour te connecter avec le compte Claude de Reda et pas celui d'Omar."
exec "$HOME/.local/bin/claude" auth login --claudeai
