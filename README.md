# bayareacats

bundle exec jekyll serve --incremental

## Airtable impact stats

Impact numbers and charts on the homepage are generated from Airtable, then rendered statically by Jekyll from `_data/impact_stats.json`.

- The headline stats use the Airtable `Analysis` interface dashboard elements.
- The yearly stacked chart is grouped from Cats table fields `Appt/Trap Year` and `Cat Type`.
- The spay/neuter page's weekly total sums `Cats (Count)` for Airtable appointments marked `Scheduled` or `Completed` that include the `Spay / Neuter` service during the most recently completed Sunday–Saturday week in Pacific time. The scheduled workflow refreshes it every Sunday.
- The adoption count comes from Shelterluv events, counting animals whose latest event is `Outcome.Adoption`.

To update locally:

```sh
AIRTABLE_TOKEN=pat_xxx SHELTERLUV_API_KEY=key_xxx node scripts/update-impact-stats.mjs
```

By default the script runs `npx -y @airtable/mcp-cli`. If you already have the CLI installed, you can use it directly:

```sh
AIRTABLE_TOKEN=pat_xxx SHELTERLUV_API_KEY=key_xxx AIRTABLE_MCP_BIN=airtable-mcp node scripts/update-impact-stats.mjs
```

In GitHub, add `AIRTABLE_TOKEN` and `SHELTERLUV_API_KEY` repository secrets. The `Update impact stats` workflow can be run manually and is also scheduled daily.

## Wishlist Angel Tree (holiday, currently off)

One switch in `_config.yml` turns the whole thing on or off: `angel_tree: true` or `false`. It controls the `/angel-tree` page, the section on the Donate page, the small floating tree on every page, the sitemap entry, and the daily ornament refresh. While it is off, `/angel-tree` sends visitors to `/donate`.

To bring it back for the season:

1. Update the wishes in `_data/angel_tree_gifts.yml` to match the current wishlists.
2. Run the `Update angel tree` workflow from the Actions tab to load current cats.
3. Set `angel_tree: true` in `_config.yml` and push. Locally, restart `jekyll serve` to pick up the change.

Where things live:

- `_includes/angel-tree/`: `page.html` (the page and its pop-up), `donate.html` (Donate section), `helper.html` (floating tree), `svg.html` (the drawing)
- `css/angel-tree.css`: all of its styles, except the floating tree, which carries its own
- `_data/angel_tree.json`: the cats, written by `scripts/update-angel-tree.mjs`
- `images/angel-tree-*` and `images/wishes/`: photos

To refresh the cats locally:

```sh
SHELTERLUV_API_KEY=key_xxx node scripts/update-angel-tree.mjs
```
