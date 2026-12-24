(function(){
  "use strict";
  // 옛 주소로 들어오면 사용자 이름 없는 새 주소로 이동합니다.
  if(/\.github\.io$/.test(location.hostname)){
    var page=location.pathname.split("/").pop()||"index.html";
    location.replace("https://chesslab-kr.pages.dev/"+page+location.search+location.hash);
    return;
  }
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
