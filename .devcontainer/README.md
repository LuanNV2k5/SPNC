# SPNC demo in GitHub Codespaces

This configuration runs the Docker Compose demo stack in a disposable Codespace. It uses only generated credentials and an empty demo database. It does not import the local demo database.

## Start

Create a Codespace for this branch with a 2-core, 8-GB machine. On first creation, `.devcontainer/start-demo.sh` builds the stack, pulls the judge language images, migrates the database, and creates the first admin.

The web port is forwarded as **private** by default. Open the forwarded port labeled **SPNC demo** in the Codespaces Ports panel. To share it, change that port's visibility to Public; anyone with the link can then reach the login page, so use only the synthetic demo accounts and data.

## First admin

The starter writes the generated `.env` outside Git history. The initial admin password is saved by itself in `$HOME/.spnc-demo-admin-password`; sign in as `demo_admin`. The app requires a password change at first login. Use the admin page to create teacher and student test accounts.

## Limits

This is a temporary trial environment. Codespaces stops after inactivity and consumes the personal account's included monthly Codespaces quota. Demo state is not backed up. Do not enter real student data or use this as a production deployment.
