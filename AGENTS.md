# The People project instructions

- Use free tools, free service tiers, and dependency-free implementations where practical for current and future features.
- Do not activate paid plans, usage billing, paid trials, paid Supabase branches, paid APIs, or subscriptions. If a feature cannot work within free limits, explain the limit and offer a free alternative before proceeding.
- Subscription billing for The People itself is deferred until the owner explicitly requests a commercial launch.
- Keep the existing HTML/CSS/JavaScript and Supabase stack. Preserve the public directory while private company records stay in separate workspace tables protected by database permissions.
- Never authorize access using editable user metadata or put service credentials in client code. Test both allowed and denied access across companies before releasing workspace changes.
