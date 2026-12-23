import React from 'react';

const ConfirmCloseDialog = ({
    isOpen,
    onClose,
    onConfirm,
} : {
    isOpen: boolean;
    onClose: () => void;
    onConfirm: () => void;
}) => {
    if (!isOpen) return null;
    return (
        <div className="fixed inset-0 bg-black/30 backdrop-blur-sm flex items-center justify-center z-50 p-4 transition-opacity duration-300 ease-in-out">
            <div className="bg-surface-light dark:bg-surface-dark rounded-3xl p-6 shadow-xl max-w-sm w-full space-y-4 animate-scale-in">
                <h2 className="text-headline-small text-on-surface-light dark:text-on-surface-dark">unsaved changes</h2>
                <p className="text-body-medium text-on-surface-variant-light dark:text-on-surface-variant-dark">
                    you have unsaved changes. leave without saving?
                </p>
                <div className="flex justify-end space-x-3 pt-4">
                    <button onClick={onClose} className="px-4 py-2 rounded-full font-medium bg-transparent text-primary-light dark:text-primary-dark hover:bg-primary-light/10 dark:hover:bg-primary-dark/10 transition-colors ripple">keep editing</button>
                    <button onClick={onConfirm} className="px-6 py-2 rounded-full font-medium bg-error-container-light dark:bg-error-container-dark text-on-error-container-light dark:text-on-error-container-dark hover:opacity-90 transition-opacity ripple">
                        discard
                    </button>
                </div>
            </div>
        </div>
    );
};

export default ConfirmCloseDialog;
