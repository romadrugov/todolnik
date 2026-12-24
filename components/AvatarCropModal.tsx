import React, { useState } from 'react';
import { ZoomIn, ZoomOut } from 'lucide-react';
import Cropper, { type Area } from 'react-easy-crop';
import { logger } from '../utils/logger';
import Sheet from './feed/Sheet';

const MAX_ZOOM = 3;

const loadImage = (url: string) => new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.addEventListener('load', () => resolve(image));
    image.addEventListener('error', reject);
    image.src = url;
});
async function cutOut(url: string, { x, y, width, height }: Area): Promise<Blob> {
    const image = await loadImage(url);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('No canvas context');
    context.drawImage(image, x, y, width, height, 0, 0, width, height);
    return new Promise((resolve, reject) => canvas.toBlob(blob => { if (blob) resolve(blob); else reject(new Error('The canvas is empty')); }, 'image/jpeg', 0.95));
}

/** Chooses the part of a photo that becomes the avatar. */
export default function AvatarCropModal({ imageSrc, onCropComplete, onCancel }: { imageSrc: string; onCropComplete: (croppedImage: Blob) => void; onCancel: () => void }) {
    const [crop, setCrop] = useState({ x: 0, y: 0 });
    const [zoom, setZoom] = useState(1);
    /** In percent of the photo for the preview, in its pixels for the result. */
    const [area, setArea] = useState<{ part: Area; pixels: Area } | null>(null);
    const [isSaving, setIsSaving] = useState(false);
    const [error, setError] = useState('');

    const save = async (done: (blob: Blob) => void) => {
        if (!area || isSaving) return;
        setIsSaving(true);
        setError('');
        try { done(await cutOut(imageSrc, area.pixels)); }
        catch (reason) {
            logger.error('Failed to crop the photo', reason, 'AvatarCropModal');
            setError('could not cut the photo. try another one.');
            setIsSaving(false);
        }
    };
    const step = (by: number) => setZoom(current => Math.max(1, Math.min(MAX_ZOOM, current + by)));
    const part = area?.part;

    return <Sheet label="your photo" className="fd-tone tone-primary is-crop" onClose={onCancel} footer={() => <>
        {error && <p className="fd-error" role="alert">{error}</p>}
        <button type="button" className="fd-main" disabled={!area || isSaving} onClick={() => void save(onCropComplete)}>{isSaving ? 'one moment' : 'save photo'}</button>
    </>}>{() => <>
        <div className="fd-line">
            <div className="is-grow">
                <h2>your photo</h2>
                <p className="fd-note">move it and zoom in</p>
            </div>
            <span className="fd-crop-preview fd-shape shape-cookie" aria-hidden="true">
                {part && <img src={imageSrc} alt="" style={{ width: `${10000 / part.width}%`, height: `${10000 / part.height}%`, left: `${-part.x * 100 / part.width}%`, top: `${-part.y * 100 / part.height}%` }} />}
            </span>
        </div>
        <div className="fd-crop" data-keeps-touch>
            <Cropper image={imageSrc} crop={crop} zoom={zoom} maxZoom={MAX_ZOOM} aspect={1} cropShape="round" showGrid={false} onCropChange={setCrop} onZoomChange={setZoom}
                onCropAreaChange={(part, pixels) => setArea({ part, pixels })} />
        </div>
        <div className="fd-line" data-keeps-touch>
            <button type="button" className="fd-icon" aria-label="zoom out" disabled={zoom <= 1} onClick={() => step(-0.25)}><ZoomOut size={22} aria-hidden="true" /></button>
            <input type="range" className="ed-slider is-grow" aria-label="zoom" min={1} max={MAX_ZOOM} step={0.01} value={zoom}
                style={{ '--fraction': (zoom - 1) / (MAX_ZOOM - 1) } as React.CSSProperties} onChange={event => setZoom(Number(event.target.value))} />
            <button type="button" className="fd-icon" aria-label="zoom in" disabled={zoom >= MAX_ZOOM} onClick={() => step(0.25)}><ZoomIn size={22} aria-hidden="true" /></button>
        </div>
    </>}</Sheet>;
}
