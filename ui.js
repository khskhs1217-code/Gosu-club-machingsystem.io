(function(){
  "use strict";
  function openHashTarget(){
    if(!location.hash)return;
    var target;
    try{target=document.querySelector(location.hash);}catch(e){}
    if(!target)return;
    var fold=target.closest("details.ui-fold");
    if(fold)fold.open=true;
    if(target.tagName==="DETAILS")target.open=true;
  }
  window.addEventListener("hashchange",function(){setTimeout(openHashTarget,30);});
  document.addEventListener("DOMContentLoaded",openHashTarget);
  openHashTarget();

  var filters=document.querySelectorAll("[data-link-filter]");
  if(filters.length){
    filters.forEach(function(btn){
      btn.addEventListener("click",function(){
        filters.forEach(function(x){x.classList.toggle("on",x===btn);});
        var value=btn.dataset.linkFilter;
        document.querySelectorAll("[data-category]").forEach(function(section){
          section.hidden=value!=="all"&&section.dataset.category!==value;
        });
      });
    });
  }
})();
