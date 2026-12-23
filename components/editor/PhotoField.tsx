import React, { useEffect, useRef, useState } from 'react';
import { ImagePlus, LoaderCircle, Plus, X } from 'lucide-react';
import type { TaskImage } from '../../types';
import { logger } from '../../utils/logger';

const MAX_IMAGES = 5;
const MAX_CAPTION = 350;

/** Photos of a task with captions. */
export default function PhotoField({ images, onChange, onUpload, onUploading, onOpen }: {
    images: TaskImage[]; onChange: (update: (images: TaskImage[]) => TaskImage[]) => void;
    onUpload: (files: File[]) => Promise<string[]>; onUploading: (isUploading: boolean) => void; onOpen: (index: number) => void;
}) {
    const input = useRef<HTMLInputElement>(null);
    /** Local pictures shown until their upload ends. */
    const [previews, setPreviews] = useState<string[]>([]);
    const [error, setError] = useState('');
    const isMounted = useRef(true);
    useEffect(() => { isMounted.current = true; return () => { isMounted.current = false; }; }, []);

    const upload = async (files: File[]) => {
        if (!files.length) return;
        const urls = files.map(file => URL.createObjectURL(file));
        setError('');
        setPreviews(urls);
        onUploading(true);
        let uploaded: string[] = [];
        try { uploaded = await onUpload(files); } catch (reason) { logger.error('Failed to upload images', reason, 'PhotoField'); }
        urls.forEach(url => URL.revokeObjectURL(url));
        if (!isMounted.current) return;
        if (uploaded.length) onChange(current => [...current, ...uploaded.map(url => ({ url, caption: '' }))]);
        if (uploaded.length < files.length) setError(files.length === 1 ? 'the photo did not upload. try again.' : `${files.length - uploaded.length} of ${files.length} photos did not upload.`);
        setPreviews([]);
        onUploading(false);
    };
    const count = images.length + previews.length;
    const pick = () => input.current?.click();
    return <div className="ed-row is-padded">
        {count === 0 ? <button type="button" className="ed-add-photo is-wide" onClick={pick}><ImagePlus size={22} aria-hidden="true" />add up to {MAX_IMAGES} photos</button>
            : <div className="ed-photos">
                {images.map((image, index) => <div key={`${index} ${image.url}`}>
                    <div className="ed-photo">
                        <button type="button" aria-label={`open photo ${index + 1}`} onClick={() => onOpen(index)}><img src={image.url} alt={image.caption} /></button>
                        <button type="button" className="ed-photo-remove" aria-label={`remove photo ${index + 1}`} onClick={() => onChange(current => current.filter(item => item !== image))}><span><X size={16} strokeWidth={2.5} aria-hidden="true" /></span></button>
                    </div>
                    <input className="user-text" aria-label={`caption of photo ${index + 1}`} placeholder="caption" maxLength={MAX_CAPTION} value={image.caption ?? ''}
                        onChange={event => { const caption = event.target.value; onChange(current => current.map(item => item === image ? { ...item, caption } : item)); }} />
                </div>)}
                {previews.map(url => <div key={url} className="ed-photo is-uploading"><img src={url} alt="" /><LoaderCircle size={28} className="animate-spin" aria-label="uploading" /></div>)}
                {count < MAX_IMAGES && !previews.length && <button type="button" className="ed-add-photo" aria-label="add a photo" onClick={pick}><Plus size={24} aria-hidden="true" />{count} of {MAX_IMAGES}</button>}
            </div>}
        {error && <p className="ed-hint" role="alert">{error}</p>}
        <input ref={input} type="file" accept="image/*" multiple className="hidden" aria-label="photo files"
            onChange={event => { const files = Array.from<File>(event.target.files ?? []).slice(0, MAX_IMAGES - count); event.target.value = ''; void upload(files); }} />
    </div>;
}
