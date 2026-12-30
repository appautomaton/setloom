/* SPDX-License-Identifier: AGPL-3.0-only */
// `?room=../../../my-room/` says in which folder a page finds the creations and songs that aren't in the library. The path begins at the folder of the library.
// Only a path within the same origin counts. Otherwise an address could bring a script from elsewhere into a published page. A browser drops tabs and line ends from an address, so none may be in it, and
// quotes and angle brackets would end the tag that prints.html and others write it into.
globalThis.VJ ??= {};
VJ.room = (room => /^(?:[^/:?#\\"'`<>\x00-\x1f\x7f]+\/)+$/.test(room) ? room : '')(new URLSearchParams(location.search).get('room') ?? '');
