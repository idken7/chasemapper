// Shared behaviour for every .recovery-modal dialog in index.html: open/close,
// focus trap and return, Escape, Enter-to-submit, busy state and inline errors.
// CSS owns the motion - .is-open is the only state it needs, so a dialog can be
// closed halfway through opening. Any element with data-modal-close dismisses it.
(function(){
    var $open = $();
    var returnFocusTo = null;

    window.openModal = function(id){
        closeModal();
        returnFocusTo = document.activeElement;
        $open = $('#' + id);
        $open.find('.field-error').each(function(){ clearFieldError($(this).parent()); });
        setModalBusy(id, false);
        $open.addClass('is-open');
        $open.find('.recovery-modal-body').scrollTop(0);
        ($open.find('[data-initial-focus]')[0] || $open.find('.recovery-modal-card')[0]).focus();
    };

    // With an id, closes only that dialog; without one, whichever is open.
    function closeModal(id){
        if (!$open.length || (id && $open[0].id !== id)) return;
        $open.removeClass('is-open');
        $open = $();
        if (returnFocusTo && document.contains(returnFocusTo)) returnFocusTo.focus();
    }
    window.closeModal = closeModal;

    function setModalBusy(id, busy){
        $('#' + id).toggleClass('is-busy', busy).find('.btn-primary').attr('aria-disabled', busy);
    }
    window.setModalBusy = setModalBusy;

    window.isModalBusy = function(id){ return $('#' + id).hasClass('is-busy'); };

    // Shows `message` inside a field row (or a dialog footer, for a failed
    // submit) until the user edits the row or the dialog is reopened.
    window.setFieldError = function($row, message){
        clearFieldError($row);
        var id = 'fieldError-' + ($row.attr('id') || $row.find('[id]').first().attr('id'));
        $row.append($('<p class="field-error" role="alert"></p>').attr('id', id).text(message));
        $row.find('.form-control').attr({'aria-invalid': 'true', 'aria-describedby': id}).first().trigger('focus');
    };

    function clearFieldError($row){
        $row.children('.field-error').remove();
        $row.find('[aria-invalid]').removeAttr('aria-invalid aria-describedby');
    }
    window.clearFieldError = clearFieldError;

    $(document).on('input change', '.recovery-modal .recovery-input-row', function(){ clearFieldError($(this)); });
    $(document).on('click', '[data-modal-close]', function(){ closeModal(); });

    $(document).on('keydown', function(e){
        if (!$open.length) return;
        if (e.key === 'Escape'){
            e.preventDefault();
            closeModal();
        } else if (e.key === 'Enter' && $(e.target).is('input:not([type=checkbox])')){
            e.preventDefault();
            $open.find('.recovery-modal-footer .btn-primary').trigger('click');
        } else if (e.key === 'Tab'){
            trapTab(e);
        }
    });

    function trapTab(e){
        var $stops = $open.find('button, input, select, textarea').filter(':visible:enabled');
        var first = $stops[0];
        var last = $stops[$stops.length - 1];
        var outside = !$stops.is(document.activeElement);
        if (e.shiftKey && (outside || document.activeElement === first)){
            e.preventDefault();
            last.focus();
        } else if (!e.shiftKey && (outside || document.activeElement === last)){
            e.preventDefault();
            first.focus();
        }
    }
})();
