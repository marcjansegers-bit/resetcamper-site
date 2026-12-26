/* De Resetcamper: booking form (posts to /api/request, checks /api/availability) */
(function(){
  var $=function(i){return document.getElementById(i)};
  var f=$('bf');if(!f)return;
  var FIELD={'e-duur':'duur-weekend','e-wie':'wie-alleen','e-wanneer':'seizoen','e-naam':'naam','e-email':'email','e-akkoord':'akkoord'};
  function radio(n){var r=f.querySelector('input[name='+n+']:checked');return r?r.value:''}
  function when(){var p=[];if($('start').value)p.push(K.label($('start').value,radio('duur')));if($('seizoen').value)p.push($('seizoen').value);var s=p.join(', ');if($('flex').checked)s+=(s?' (flexibel)':'Flexibel');return s}
  function setS(id,v){var e=$(id);if(v){e.textContent=v;e.classList.remove('empty')}else{e.textContent='Nog niet gekozen';e.classList.add('empty')}}
  function steps(){var b=document.querySelectorAll('.bsec');var ok=[!!radio('duur'),!!radio('wie'),!!(when()),false,!!($('naam').value.trim()&&/^\S+@\S+\.\S+$/.test($('email').value.trim())&&$('akkoord').checked)];b.forEach(function(e,i){e.classList.toggle('done',ok[i])})}
  function update(){steps();setS('s-duur',radio('duur'));var w=radio('wie');setS('s-wie',w?w+', '+$('aantal').value+(Number($('aantal').value)===1?' persoon':' personen'):'');setS('s-wanneer',when())}
  f.addEventListener('input',update);f.addEventListener('change',update);update();
  /* ---------- beschikbaarheidskalender ---------- */
  var K=(function(){
    var MN=['januari','februari','maart','april','mei','juni','juli','augustus','september','oktober','november','december'];
    var DN=['zondag','maandag','dinsdag','woensdag','donderdag','vrijdag','zaterdag'];
    var NIGHTS={'Een weekend':2,'Een midweek':4,'Een week of langer':7},STARTDOW={'Een weekend':5,'Een midweek':1};
    var A={busy:[],vanaf:'2027-03-01',tot:'2027-12-31',vandaag:new Date().toISOString().slice(0,10)},ok=false,cur=null;
    function pad(n){return String(n).padStart(2,'0')}
    function iso(y,m,d){return y+'-'+pad(m+1)+'-'+pad(d)}
    function addD(s,n){var d=new Date(s+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)}
    function dw(s){return new Date(s+'T00:00:00Z').getUTCDay()}
    function nice(s,yr){var p=s.split('-');return DN[dw(s)]+' '+Number(p[2])+' '+MN[Number(p[1])-1]+(yr?' '+p[0]:'')}
    function endOf(s,du){return addD(s,NIGHTS[du]||2)}
    function label(s,du){if(!du)return nice(s,true);var e=endOf(s,du);return nice(s,s.slice(0,4)!==e.slice(0,4))+' t/m '+nice(e,true)}
    function isBusy(d){return A.busy.some(function(r){return r.start<=d&&d<r.end})}
    function clash(s,e){return A.busy.some(function(r){return s<r.end&&r.start<e})}
    function lo(){return A.vanaf>A.vandaag?A.vanaf:A.vandaag}
    // Waarom deze dag geen startdag kan zijn ('' = kan wel)
    function why(d,du){
      if(d<lo()||d>A.tot)return'uit';
      if(isBusy(d))return'bezet';
      if(!du)return'';
      if(STARTDOW[du]!==undefined&&dw(d)!==STARTDOW[du])return'dag';
      if(clash(d,endOf(d,du)))return'past';
      return'';
    }
    function tip(du,warn){
      var t=!ok?'':!du?'Kies eerst bij stap 1 hoe lang je weg wilt. Dan zie je op welke dagen je kunt beginnen.':du==='Een weekend'?'Een weekend begint op vrijdag en duurt tot zondag.':du==='Een midweek'?'Een midweek begint op maandag en duurt tot vrijdag.':'Een week begint op de dag die jij kiest.';
      if(warn)t=warn;$('kal-tip').textContent=t;$('kal-tip').classList.toggle('warn',!!warn);
    }
    function render(){
      var du=radio('duur'),sel=$('start').value,selEnd=sel&&du?endOf(sel,du):sel;
      var y=cur.getUTCFullYear(),m=cur.getUTCMonth();
      $('kal-title').textContent=MN[m]+' '+y;$('kal').classList.toggle('wacht',!du);
      var first=lo().slice(0,7),last=A.tot.slice(0,7),ym=iso(y,m,1).slice(0,7);
      $('kal-prev').disabled=ym<=first;$('kal-next').disabled=ym>=last;
      var h=['ma','di','wo','do','vr','za','zo'].map(function(d){return '<div class="kal-dn" aria-hidden="true">'+d+'</div>'}).join('');
      var off=(new Date(Date.UTC(y,m,1)).getUTCDay()+6)%7,days=new Date(Date.UTC(y,m+1,0)).getUTCDate();
      for(var i=0;i<off;i++)h+='<span class="kal-d leeg" aria-hidden="true"></span>';
      for(var d=1;d<=days;d++){
        var k=iso(y,m,d),w=why(k,du),cls='kal-d',st='',can=!w;
        if(w==='uit')cls+=' uit';else if(w==='bezet'){cls+=' bezet';st=', bezet'}else if(!w){cls+=' vrij';st=', vrij'}else st=', geen startdag';
        if(sel&&k>=sel&&k<=selEnd){cls+=k===sel?' kies':' in';st+=k===sel?', jouw startdatum':', in jouw periode'}
        h+='<button type="button" class="'+cls+'" data-d="'+k+'"'+(can?'':' aria-disabled="true"')+(k===sel?' aria-pressed="true"':'')+' aria-label="'+nice(k,true)+st+'"'+(can?'':' tabindex="-1"')+'>'+d+'</button>';
      }
      $('kal-grid').innerHTML=h;
      $('kal-pick').innerHTML=sel?'Gekozen: '+label(sel,du)+' <button type="button" id="kal-clear">Wissen</button>':'';
    }
    function pick(k){
      var du=radio('duur'),w=why(k,du);
      if(!du&&w!=='uit'&&w!=='bezet'){tip(du,'Kies eerst bij stap 1 hoe lang je weg wilt.');var r=$('duur-weekend');r.closest('.bsec').scrollIntoView({block:'center'});r.focus({preventScroll:true});return}
      if(w==='bezet'){tip(du,'Deze dag is al bezet. Kies een vrije dag.');return}
      if(w==='dag'){tip(du,du==='Een weekend'?'Een weekend begint op een vrijdag. Kies een vrijdag.':'Een midweek begint op een maandag. Kies een maandag.');return}
      if(w==='past'){tip(du,'Vanaf deze dag past je reset niet meer, want een deel van de periode is bezet.');return}
      if(w)return;
      $('start').value=k;show('e-bezet',false);show('e-wanneer',false);tip(du);render();update();
      var b=$('kal-grid').querySelector('[data-d="'+k+'"]');if(b)b.focus({preventScroll:true});
    }
    // Na een andere keuze bij stap 1: past de gekozen datum nog?
    function recheck(){
      if(!ok)return;var du=radio('duur'),s=$('start').value;
      if(s&&why(s,du)){$('start').value='';tip(du,'Je startdatum past niet bij deze keuze. Kies opnieuw een dag.')}else tip(du);
      render();
    }
    function move(n){cur=new Date(Date.UTC(cur.getUTCFullYear(),cur.getUTCMonth()+n,1));render()}
    $('kal-prev').addEventListener('click',function(){move(-1)});
    $('kal-next').addEventListener('click',function(){move(1)});
    $('kal-grid').addEventListener('click',function(e){var b=e.target.closest('[data-d]');if(b)pick(b.dataset.d)});
    $('kal-pick').addEventListener('click',function(e){if(e.target.id==='kal-clear'){$('start').value='';render();update();tip(radio('duur'))}});
    function load(){
      return fetch('/api/availability',{cache:'no-store'}).then(function(r){return r.json()}).then(function(j){
        if(j.fout||!j.vanaf)throw new Error('geen data');
        A={busy:j.busy||[],vanaf:j.vanaf,tot:j.tot,vandaag:j.vandaag||A.vandaag};ok=true;
        if(!cur){var s=lo();cur=new Date(Date.UTC(+s.slice(0,4),+s.slice(5,7)-1,1))}
        $('kal').hidden=lo()>A.tot;tip(radio('duur'));render();
      }).catch(function(){ok=false;$('kal').hidden=true});
    }
    load();
    return {label:label,recheck:recheck,reload:load,render:render};
  })();
  f.querySelectorAll('input[name=duur]').forEach(function(r){r.addEventListener('change',K.recheck)});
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
      if(r.status===409||(r.status===400&&j.veld==='start')){if(r.status===400)$('e-bezet').textContent=j.error;else $('e-bezet').textContent='Deze periode is net bezet geraakt. Kies een andere datum.';show('e-bezet',true);$('start').value='';K.reload();update();$('e-bezet').scrollIntoView({block:'center'});$('msg').textContent='';if(btn)btn.disabled=false;return}
      if(!r.ok||!j.ok)throw new Error(j.error||'fout');
      ref=j.ref;mailed=!!j.bevestigingsmail;
    }catch(err){
      if(btn)btn.disabled=false;
      $('msg').innerHTML='Versturen lukt nu niet. Probeer het zo nog eens, of mail ons op <a href="mailto:Resetcamper@gmail.com">Resetcamper@gmail.com</a>.';return;
    }
    try{
      $('msg').textContent='';
      $('t-naam').textContent=naam.split(/\s+/)[0];$('t-ref').textContent='Referentie '+ref;
      // Alleen een mail beloven als die echt verstuurd is (zonder SMTP-instellingen gaat er geen mail uit).
      if(mailed)$('t-mail').textContent='We hebben je een bevestiging gemaild op '+email+'. Staat hij er niet? Kijk even in je spam.';
      // Zo leest het als een zin tegen de bezoeker: "een weekend met je partner" in plaats van "met mijn partner".
      var WIE={'Alleen':'alleen','Met mijn partner':'met je partner','Met vrienden of vriendinnen':'met vrienden of vriendinnen','Ouder en kind':'als ouder en kind'};
      $('t-sum').textContent=rec.duur.toLowerCase()+' '+(WIE[rec.wie]||rec.wie.toLowerCase());
      f.hidden=true;$('thanks').hidden=false;$('thanks').scrollIntoView({block:'start'});$('thanks').focus({preventScroll:true});
    }catch(err){}
  });
})();
