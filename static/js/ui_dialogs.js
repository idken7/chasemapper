(function(){
    // Shows a brief message, replacing any that is still up.
    var toastTimer = null;
    window.showAppToast = function(msg, timeout){
        var $toast = $('#app-toast');
        if ($toast.length === 0){
            $toast = $('<div id="app-toast" class="app-toast" role="status"></div>').appendTo('body');
        }
        $toast.text(msg)[0].getBoundingClientRect(); // commit the start position before entering
        $toast.addClass('is-visible');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(function(){ $toast.removeClass('is-visible'); }, timeout || 3000);
    };

})();
