# Working in this repo

- Run the README commands from the repository root to [set up the workspace](README.md#set-up) and [run an app](README.md#run-an-app).
- Check the root and app `package.json` for names and scripts. See the [example](apps/example/package.json).
- Check the code for current behavior. Read [VISION.md](VISION.md) for the intended design.
- Enforce a rule in code, a test or a check whenever possible. Write it in docs only when it can't be enforced.
- Add a code comment only for a reason the code can't show, such as a constraint, an invariant or a gotcha. Never restate the code or describe its history.
- Before pushing a runtime change or opening a pull request for one, run the app and use the change the way a user or client would. Record what you observed. Passing tests are not enough.
- Before writing a pull request description, read `.github/PULL_REQUEST_TEMPLATE.md` from the repo root, verify the change and fill in the template.
- Before writing a GitHub issue description, read `.github/ISSUE_TEMPLATE/task.md` from the repo root. Follow the comments and fill in the Markdown body. Leave out the metadata and comments.
