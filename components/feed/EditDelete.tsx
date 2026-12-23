import React, { useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import type { CloseSheet } from './Sheet';

/** Bottom of a sheet. Deletes only after a second tap. */
export default function EditDelete({ close, onEdit, onDelete }: { close: CloseSheet; onEdit?: () => void; onDelete?: () => void }) {
    const [sure, setSure] = useState(false);
    return <div className="fd-group">
        {onEdit && <button type="button" onClick={() => close(onEdit)}><Pencil size={18} aria-hidden="true" />edit</button>}
        {onDelete && <button type="button" className="is-danger" onClick={() => (sure ? close(onDelete) : setSure(true))}>
            <Trash2 size={18} aria-hidden="true" />{sure ? 'delete for good?' : 'delete'}
        </button>}
    </div>;
}
