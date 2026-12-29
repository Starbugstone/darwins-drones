#!/usr/bin/env bash
# CI runs this after its tests pass. It commits the static site and the installer, and nothing
# else, to deploy-preprod or deploy-production. Those branches share no history with main.
# Usage: publish-artifact.sh develop|main FULL_COMMIT_SHA
set -euo pipefail
cd "$(dirname "$0")/.."
source_branch=${1:?Usage: publish-artifact.sh develop|main FULL_COMMIT_SHA}
sha=${2:?Full commit SHA required}
case "$source_branch" in
  develop) deploy_branch=deploy-preprod ;;
  main) deploy_branch=deploy-production ;;
  *) echo 'Only develop and main are deployed.' >&2; exit 1 ;;
esac
[[ "$sha" =~ ^[a-f0-9]{40}$ ]] || { echo 'Need a full commit SHA.' >&2; exit 1; }

remote_head() { git ls-remote --exit-code origin "refs/heads/$1" | cut -f1; }
# A re-run of an old workflow must not put an old commit back.
head=$(remote_head "$source_branch") # A separate assignment, so a failed lookup stops the script.
[[ "$head" == "$sha" ]] || { echo "$source_branch has moved past $sha; nothing published."; exit 0; }

work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
export GIT_INDEX_FILE="$work/index"
# Copy Git objects directly. Tree IDs cover every path, mode and byte, including nested files.
holding=d1901b4a097e4cde675937e3cb06ed4c123602b7
[[ "$(git ls-tree "$sha" site)" == "040000 tree $holding"$'\tsite' ]] || {
  echo 'Expected the reviewed site/ holding page and .htaccess.' >&2; exit 1
}
git read-tree --prefix=installer/ "$sha:scripts/o2switch"
git read-tree --prefix=public/ "$sha:site"
if [[ "$source_branch" == develop ]]; then
  reviewed=622ecbaf4024811f9a4763c1fd88a7befdcd3815
  [[ "$(git ls-tree "$sha" arcade)" == "040000 tree $reviewed"$'\tarcade' ]] || {
    echo 'Preprod requires the reviewed arcade/ tree. See docs/deployment.md.' >&2; exit 1
  }
  git update-index --force-remove public/index.html
  git read-tree --prefix=public/ "$sha:arcade"
fi
record=$(printf '{"branch":"%s","commit":"%s"}\n' "$source_branch" "$sha" | git hash-object -w --stdin)
git update-index --add --cacheinfo 100644 "$record" source.json
tree=$(git write-tree)
parent=()
if previous=$(remote_head "$deploy_branch"); then
  git fetch --quiet --no-tags origin "refs/heads/$deploy_branch"
  [[ "$(git rev-parse "$previous^{tree}")" != "$tree" ]] || { echo "$sha is already published."; exit 0; }
  parent=(-p "$previous")
fi
commit=$(git commit-tree "$tree" "${parent[@]}" -m "Artifact of $source_branch at $sha")
# Never forced: if another run published first, this one fails instead of overwriting it.
git push --quiet origin "$commit:refs/heads/$deploy_branch"
echo "Published $sha to $deploy_branch as $commit."
