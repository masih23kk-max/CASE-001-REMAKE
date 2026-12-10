# Agent Reach — Codespaces setup

This repository is kept as a lightweight launcher for Agent Reach. The setup runs in the Codespaces user's home/tool environment; it does not place Agent Reach inside the project directory.

## Start

1. Open this repository in GitHub Codespaces.
2. Wait for the post-create setup to finish.
3. In the terminal, run:

```bash
agent-reach doctor --text
```

If setup did not run automatically, run:

```bash
curl -LsSf https://astral.sh/uv/install.sh | sh
source "$HOME/.local/bin/env"
uv tool install https://github.com/Panniantong/Agent-Reach/releases/latest/download/agent-reach.zip
agent-reach setup
agent-reach doctor --text
```

Agent Reach is a command-line tool for supported external sources. Installing it in Codespaces does not connect it directly to ChatGPT; an agent/runtime that can invoke its tools is still required.

