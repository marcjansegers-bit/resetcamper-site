/* De Resetcamper: booking form (posts to /api/request, checks /api/availability) */
(function(){
  var $=function(i){return document.getElementById(i)};
  var f=$('bf');if(!f)return;
  var FIELD={'e-duur':'duur-weekend','e-wie':'wie-alleen','e-wanneer':'start','e-naam':'naam','e-email':'email','e-akkoord':'akkoord'};
  function radio(n){var r=f.querySelector('input[name='+n+']:checked');return r?r.value:''}
  function fmtDate(v){if(!v)return'';var p=v.split('-');return p[2]+'-'+p[1]+'-'+p[0]}
  function when(){var p=[];if($('start').value)p.push(fmtDate($('start').value));if($('seizoen').value)p.push($('seizoen').value);var s=p.join(', ');if($('flex').checked)s+=(s?' (flexibel)':'Flexibel');return s}
  function setS(id,v){var e=$(id);if(v){e.textContent=v;e.classList.remove('empty')}else{e.textContent='Nog niet gekozen';e.classList.add('empty')}}
  function steps(){var b=document.querySelectorAll('.bsec');var ok=[!!radio('duur'),!!radio('wie'),!!(when()),false,!!($('naam').value.trim()&&/^\S+@\S+\.\S+$/.test($('email').value.trim())&&$('akkoord').checked)];b.forEach(function(e,i){e.classList.toggle('done',ok[i])})}
  function update(){steps();setS('s-duur',radio('duur'));var w=radio('wie');setS('s-wie',w?w+', '+$('aantal').value+(Number($('aantal').value)===1?' persoon':' personen'):'');setS('s-wanneer',when())}
  f.addEventListener('input',update);f.addEventListener('change',update);update();
  var busy=[];fetch('/api/availability').then(function(r){return r.json()}).then(function(j){busy=j.busy||[]}).catch(function(){});
  function addD(iso,n){var d=new Date(iso+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)}
  function chkBusy(){var st=$('start').value,du=radio('duur');if(!st||!du){show('e-bezet',false);return}var n=du==='Een weekend'?2:du==='Een midweek'?4:7,en=addD(st,n);show('e-bezet',busy.some(function(x){return st<x.end&&x.start<en}))}
  $('start').addEventListener('change',chkBusy);f.addEventListener('change',chkBusy);
  function show(id,on){$(id).classList.toggle('show',on)}
  f.addEventListener('submit',async function(e){
    e.preventDefault();
    var ok=true,naam=$('naam').value.trim(),email=$('email').value.trim();
    var c=[['e-duur',!!radio('duur')],['e-wie',!!radio('wie')],['e-wanneer',!!(when()&&when()!=='Flexibel'||$('flex').checked)],['e-naam',!!naam],['e-email',/^\S+@\S+\.\S+$/.test(email)],['e-akkoord',$('akkoord').checked]];
    var first=null;c.forEach(function(x){show(x[0],!x[1]);if(!x[1]){ok=false;if(!first)first=x[0]}});
    c.forEach(function(x){var el=$(FIELD[x[0]]);if(el){if(x[1])el.removeAttribute('aria-invalid');else el.setAttribute('aria-invalid','true')}});
    if(!ok){var fe=$(FIELD[first]);$(first).scrollIntoView({block:'center'});if(fe)fe.focus({preventScroll:true});return}
    var extras=[['x-gebed','stilte en gebed'],['x-gesprek','gespreksvragen'],['x-plekken','kampeerplekken'],['x-tracker','Resettracker eerst']].filter(function(x){return $(x[0]).checked}).map(function(x){return x[1]});
    var rec={naam:naam,email:email,tel:$('tel').value.trim(),duur:radio('duur'),wie:radio('wie'),aantal:Number($('aantal').value),startdatum:$('start').value,periode:$('seizoen').value,flexibel:$('flex').checked,extras:extras,bericht:$('bericht').value.trim(),akkoord:true,website:$('website').value};
    var ref='',mailed=false,btns=f.querySelectorAll('button[type=submit]'),btn={set disabled(v){btns.forEach(function(x){x.disabled=v;x.setAttribute('aria-busy',v?'true':'false')})}};btn.disabled=true;
    $('msg').textContent='Even geduld...';show('e-bezet',false);
    try{
      var r=await fetch('/api/request',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(rec)});
      var j=await r.json().catch(function(){return{}});
      if(r.status===409){show('e-bezet',true);$('e-bezet').scrollIntoView({block:'center'});$('msg').textContent='';if(btn)btn.disabled=false;return}
      if(!r.ok||!j.ok)throw new Error(j.error||'fout');
      ref=j.ref;mailed=!!j.bevestigingsmail;
    }catch(err){
      if(btn)btn.disabled=false;
      $('msg').innerHTML='Versturen lukt nu niet. Probeer het zo nog eens, of mail ons op <a href="mailto:Resetcamper@gmail.com">Resetcamper@gmail.com</a>.';return;
    }
    try{
      $('msg').textContent='';
      $('t-naam').textContent=naam;$('t-ref').textContent='Referentie '+ref;
      if(mailed){$('t-ref').insertAdjacentHTML('afterend','<p>We hebben je een bevestiging gemaild op '+email.replace(/[<>&"]/g,'')+'. Staat hij er niet? Kijk even in je spam.</p>')}
      $('t-sum').textContent=(rec.duur+' '+rec.wie).toLowerCase();
      f.hidden=true;$('thanks').hidden=false;window.scrollTo(0,0);$('thanks').focus({preventScroll:true});
    }catch(err){}
  });
})();
