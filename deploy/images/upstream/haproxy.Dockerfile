# the production pin of haproxy (infra/ansible), here so dependabot proposes
# updates for it. tests/pins fails until the ansible pin equals this line.
FROM haproxy:3.5.0-alpine@sha256:3d582482834d79c27172e8fcfb4ca8d1e5b083bb13ad0381a4015d4e4ec05ad9
