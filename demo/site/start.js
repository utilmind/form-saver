(function () {
    'use strict';

    // The preceding deferred CDN script has either executed or failed.
    var config = document.currentScript.dataset;

    function load(src, ready) {
        var script = document.createElement('script');
        script.src = src;
        script.onload = ready;
        document.head.appendChild(script);
    }

    function start() {
        load(config.demo, null);
    }

    if (window.FormSaver && typeof window.FormSaver.init === 'function' ||
        window.jQuery && typeof window.jQuery.fn.initFormSaver === 'function') {
        start();
    } else {
        load(config.fallback, start);
    }
})();
