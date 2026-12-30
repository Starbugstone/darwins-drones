#!/usr/bin/env bash
# CI runs this after its tests pass. It commits the static site and the installer, and nothing
# else, to deploy-preprod or deploy-production. Those branches share no history with main.
# Usage: publish-artifact.sh develop|main FULL_COMMIT_SHA [WEB_TAR]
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
require_current_source() {
  local head
  head=$(remote_head "$source_branch") # A separate assignment, so a failed lookup stops the script.
  [[ "$head" == "$sha" ]] || { echo "$source_branch has moved past $sha; nothing published."; exit 0; }
}
# A re-run of an old workflow must not put an old commit back.
require_current_source

work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
export GIT_INDEX_FILE="$work/index"
# Copy Git objects directly. Tree IDs cover every path, mode and byte, including nested files.
holding=d1901b4a097e4cde675937e3cb06ed4c123602b7
[[ "$(git ls-tree "$sha" site)" == "040000 tree $holding"$'\tsite' ]] || {
  echo 'Expected the reviewed site/ holding page and .htaccess.' >&2; exit 1
}
git read-tree --prefix=installer/ "$sha:scripts/o2switch"
if [[ "$source_branch" == develop ]]; then
  # Never unpack an unchecked build or execute anything from it in the write job.
  archive=${3:?Preprod requires web.tar}
  [[ -f "$archive" && ! -L "$archive" ]] || { echo 'Expected a regular web.tar.' >&2; exit 1; }
  cp -- "$archive" "$work/web.tar"
  reviewed=622f293fc6d400d8f119618f6651f8711718ad5981661444131d0c7f48df75eb
  [[ "$(sha256sum < "$work/web.tar")" == "$reviewed  -" ]] || {
    echo 'Preprod requires the reviewed web archive. See docs/deployment.md.' >&2; exit 1
  }
  mkdir "$work/public"
  tar -xf "$work/web.tar" -C "$work/public"
  git --work-tree="$work" add -f -- public/index.html public/assets
  git update-index --add --cacheinfo 100644 "$(git rev-parse "$sha:site/.htaccess")" public/.htaccess
  [[ "$(git write-tree --prefix=public/)" == 51decc00ee1952234d8527c8f339b7579b030c34 ]] || {
    echo 'Unexpected preprod public tree.' >&2; exit 1
  }
else
  git read-tree --prefix=public/ "$sha:site"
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
# The preprod source can advance while we verify and assemble the web archive.
if [[ "$source_branch" == develop ]]; then require_current_source; fi
# Never forced: if another run published first, this one fails instead of overwriting it.
git push --quiet origin "$commit:refs/heads/$deploy_branch"
echo "Published $sha to $deploy_branch as $commit."
