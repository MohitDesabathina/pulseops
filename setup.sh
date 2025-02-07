#!/bin/sh
set -eu
cd "$(dirname "$0")"
mkdir -p .runtime/cache
case "$(uname -m)" in
arm64) arch=arm64; nodearch=arm64; nh=ff6e17d4874b76d272212b908cc020d6e815fba5a6c7eaaa06add725840307fd; ph=9b104a44c145964e774e03a846a81a7021afc2647410a8d486119ca72e8523df; gh=7aeb4f697196144776e235a91f0dfd9d77ee5573c2f63e6af508d563a29203a1;;
x86_64) arch=amd64; nodearch=x64; nh=977614af0504c81045e7fd85596dbca0e5f951b96681516dadafedcca8c447f7; ph=4828ff9547ed628178fb21aa53f7325669cb131eeca77fda502e38b806578948; gh=1a15fa335e506537ee0a88bafc38accedc84939705bbb7a04b713dd06980ea0a;;
*) exit 2;;
esac
mode=${1:-online}
install_archive(){
 path=".runtime/cache/$1-$arch.tgz"
 if [ ! -f "$path" ]; then
   [ "$mode" != offline ] || exit 1
   curl -fsSL "$2" -o "$path"
 fi
 echo "$3  $path" | shasum -a 256 -c -
 mkdir -p ".runtime/$1"
 tar -xzf "$path" --strip-components 1 -C ".runtime/$1"
}
install_archive node "https://nodejs.org/dist/v24.22.3/node-v24.22.3-darwin-$nodearch.tar.gz" "$nh"
install_archive prom "https://github.com/prometheus/prometheus/releases/download/v3.17.0/prometheus-3.17.0.darwin-$arch.tar.gz" "$ph"
install_archive gf "https://dl.grafana.com/grafana/release/13.4.1/grafana_13.4.1_50820429376_darwin_$arch.tar.gz" "$gh"
export PATH="$PWD/.runtime/node/bin:$PATH" npm_config_cache="$PWD/.runtime/cache/npm" npm_config_audit=false npm_config_update_notifier=false
if [ "$mode" = offline ]; then export npm_config_offline=true; fi
npm ci --ignore-scripts
npm run build
