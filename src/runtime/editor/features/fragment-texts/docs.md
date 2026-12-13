## Overview

Edit on a fragment that declares texts (`texts` in `defineBlokkliFragment()`)
opens this overlay: a table of the fragment's texts, by label and in the order
of its definition, also those that no element on the page shows. A text that
isn't stored is empty, with its default as the placeholder; clearing a text that
isn't required shows its default again. Closing the overlay saves the changed
texts in one batch.

It opens in editing mode. The adapter needs `updateFieldValueBatched`, and
`buildEditableFrameUrl` for markup texts.
