# Guides

A dual-axis index into this repository's guides, by concept and by directory.

## By concept

| Concept | Spec                     | Source                                                       | Tests                       |
| ------- | ------------------------ | ------------------------------------------------------------ | --------------------------- |
| Cortex  | [`cortex.md`](cortex.md) | [`src/core`](../src/core)<br>[`src/browser`](../src/browser) | [`tests/src`](../tests/src) |

## By directory

| Directory     | Guide                    |
| ------------- | ------------------------ |
| `src/core`    | [`cortex.md`](cortex.md) |
| `src/browser` | [`cortex.md`](cortex.md) |

## Mirrored dependency guides

[`cortex.md`](cortex.md) is the only guide sourced here. Every other file in this directory is a
byte-identical mirror of a dependency's own guide, documenting that package's surface rather than
anything sourced in this repository, and kept here so a reader can follow a boundary this package
crosses without leaving the guide set.

Refresh a mirror from its own repository rather than editing it here: a rewritten copy is a
translation, and no comparison against the fetched bytes can check it.
