---
title: "macOS Dev Environment Setup"
tags: [macos, setup, tools, homebrew]
category: "guides"
---

# macOS Dev Environment Setup

A complete walkthrough for setting up a productive development environment on macOS from scratch. Useful after a fresh install or when onboarding a new machine.

## Prerequisites

- macOS 13 Ventura or later (works on Sonoma too)
- An Apple ID with iCloud (for Xcode downloads if needed)
- Admin privileges on the machine

Start by installing Apple's Command Line Tools — required by Homebrew and Git:

```bash
xcode-select --install
```

A dialog will prompt you to install. This takes 5–10 minutes. Once done, verify:

```bash
xcode-select -p
# Expected: /Library/Developer/CommandLineTools
```

## Homebrew Setup

[Homebrew](https://brew.sh) is the backbone of macOS development tooling. Install it:

```bash
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
```

On Apple Silicon (M1/M2/M3), Homebrew installs to `/opt/homebrew`. Add it to your shell path:

```bash
echo 'eval "$(/opt/homebrew/bin/brew shellenv)"' >> ~/.zprofile
source ~/.zprofile
```

Verify installation and update:

```bash
brew --version
brew update && brew upgrade
```

Install essential utilities immediately:

```bash
brew install git wget curl jq tree ripgrep fd bat
```

## Node.js + nvm

Never install Node.js directly — use `nvm` (Node Version Manager) to switch between versions per project.

```bash
brew install nvm
```

Add to `~/.zshrc`:

```bash
export NVM_DIR="$HOME/.nvm"
[ -s "/opt/homebrew/opt/nvm/nvm.sh" ] && \. "/opt/homebrew/opt/nvm/nvm.sh"
[ -s "/opt/homebrew/opt/nvm/etc/bash_completion.d/nvm" ] && \. "/opt/homebrew/opt/nvm/etc/bash_completion.d/nvm"
```

Reload and install Node:

```bash
source ~/.zshrc
nvm install --lts          # install latest LTS
nvm use --lts
nvm alias default node     # set as default
node --version             # verify
```

Enable Corepack (for Yarn/pnpm without global installs):

```bash
corepack enable
```

## Git Configuration

Set your global identity — this appears in every commit:

```bash
git config --global user.name "Your Name"
git config --global user.email "you@example.com"
git config --global init.defaultBranch main
git config --global pull.rebase false
```

Generate an SSH key for GitHub:

```bash
ssh-keygen -t ed25519 -C "you@example.com"
eval "$(ssh-agent -s)"
ssh-add --apple-use-keychain ~/.ssh/id_ed25519
```

Copy the public key and add it to [GitHub SSH settings](https://github.com/settings/keys):

```bash
pbcopy < ~/.ssh/id_ed25519.pub
```

Test the connection:

```bash
ssh -T git@github.com
# Expected: Hi username! You've successfully authenticated...
```

Helpful global `.gitignore` for macOS:

```bash
echo ".DS_Store\n.DS_Store?\n._*\n.Spotlight-V100\n.Trashes\nIcon?\nehthumbs.db\nThumbs.db" > ~/.gitignore_global
git config --global core.excludesfile ~/.gitignore_global
```

## VS Code Extensions

Install VS Code from the [official site](https://code.visualstudio.com) or via Homebrew:

```bash
brew install --cask visual-studio-code
```

Install the `code` CLI command from within VS Code: `Cmd+Shift+P` → "Shell Command: Install 'code' command in PATH".

Recommended extensions (install via `code --install-extension`):

```bash
code --install-extension dbaeumer.vscode-eslint
code --install-extension esbenp.prettier-vscode
code --install-extension ms-vscode.vscode-typescript-next
code --install-extension eamodio.gitlens
code --install-extension ms-azuretools.vscode-docker
code --install-extension bradlc.vscode-tailwindcss
code --install-extension PKief.material-icon-theme
```

Useful `settings.json` snippets:

```json
{
  "editor.formatOnSave": true,
  "editor.defaultFormatter": "esbenp.prettier-vscode",
  "editor.tabSize": 2,
  "editor.bracketPairColorization.enabled": true,
  "terminal.integrated.defaultProfile.osx": "zsh"
}
```

## Terminal Setup

Install [iTerm2](https://iterm2.com) for a better terminal experience:

```bash
brew install --cask iterm2
```

Install [Oh My Zsh](https://ohmyz.sh) for plugins and themes:

```bash
sh -c "$(curl -fsSL https://raw.githubusercontent.com/ohmyzsh/ohmyzsh/master/tools/install.sh)"
```

Install the [Starship](https://starship.rs) prompt (fast, cross-shell, informative):

```bash
brew install starship
echo 'eval "$(starship init zsh)"' >> ~/.zshrc
```

Install `zsh-autosuggestions` and `zsh-syntax-highlighting` plugins:

```bash
brew install zsh-autosuggestions zsh-syntax-highlighting
echo "source $(brew --prefix)/share/zsh-autosuggestions/zsh-autosuggestions.zsh" >> ~/.zshrc
echo "source $(brew --prefix)/share/zsh-syntax-highlighting/zsh-syntax-highlighting.zsh" >> ~/.zshrc
source ~/.zshrc
```

## Final Checks

Run these to verify everything is in order:

```bash
node --version    # v20.x or later
npm --version     # 10.x or later
git --version     # 2.40+
brew --version    # 4.x
code --version    # 1.85+
```

You're good to go. For project-specific tooling (Docker, Python, databases), add those as needed per project.
