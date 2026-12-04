const compare = new Intl.Collator(undefined, {
    numeric:     true,
    sensitivity: 'base',
}).compare;

const sortKey = (cell) => {
    const sort = cell.getAttribute('sort');
    if (sort && cell.classList.contains('date')) {
        return String(new Date(sort).getTime());
    }
    return (sort ?? cell.textContent).trim();
};

const sortTable = (table, headers, col, desc) => {
    for (const th of headers) {
        th.classList.remove('tablesorter-headerAsc', 'tablesorter-headerDesc');
        th.removeAttribute('aria-sort');
    }
    const th = headers[col];
    th.classList.add(desc ? 'tablesorter-headerDesc' : 'tablesorter-headerAsc');
    th.setAttribute('aria-sort', desc ? 'descending' : 'ascending');

    for (const tbody of table.tBodies) {
        const rows = [...tbody.rows].map(row => [sortKey(row.cells[col]), row]);
        rows.sort(([a], [b]) => desc ? compare(b, a) : compare(a, b));
        tbody.append(...rows.map(([, row]) => row));
    }
};

for (const table of document.querySelectorAll('table.tablesorter')) {
    // Multi-row headers (e.g. lab dashboard) are sorted by their last row.
    const headers = [...(table.tHead?.rows[table.tHead.rows.length - 1]?.cells ?? [])];
    const sortable = headers.filter(th => !th.classList.contains('no-sort'));
    if (!sortable.length) continue;

    for (const th of sortable) {
        const index = headers.indexOf(th);
        const button = document.createElement('button');
        button.type = 'button';
        button.append(...th.childNodes);
        th.append(button);
        th.classList.add('tablesorter-header');
        th.addEventListener('click', () => {
            const desc = th.getAttribute('aria-sort') === 'ascending';
            sortTable(table, headers, index, desc);
        });
    }

    let sortid = table.dataset.defaultSort;
    if (!sortid) {
        const match = window.location.search.match(/[?&]sort=\[\[([0-9,]+)\]\]/);
        sortid = match ? decodeURIComponent(match[1]) : '0,0';
    }
    let [col, dir] = sortid.split(',').map(Number);
    if (!sortable.includes(headers[col])) {
        col = headers.indexOf(sortable[0]);
        dir = 0;
    }
    sortTable(table, headers, col, dir === 1);
}
