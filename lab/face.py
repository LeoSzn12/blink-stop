# Draws a made-up shaded face (no real person) for the fake camera: open and closed eyes.
import numpy as np, subprocess, os
from PIL import Image, ImageDraw, ImageFilter
W,H=640,480; S=2
def face(open_, mouth=0.0, dx=0, dy=0, light=1.0, scale=1.0):
    w,h=W*S,H*S
    yy,xx=np.mgrid[0:h,0:w].astype(float)
    cx,cy=w/2+dx*S,h*0.5+dy*S
    k=scale*S
    img=np.zeros((h,w,3)); img[:]=(96,110,124); img+= (yy/h)[...,None]*-25
    # neck, shoulders
    neck=(abs(xx-cx)<48*k)&(yy>cy+90*k); img[neck]=(176,124,98)
    sh=((xx-cx)/(210*k))**2+((yy-(cy+270*k))/(110*k))**2<1; img[sh]=(50,70,120)
    # hair behind
    hair=((xx-cx)/(108*k))**2+((yy-(cy-28*k))/(138*k))**2<1; img[hair]=(45,30,22)
    # head
    ex=(xx-cx)/(92*k); ey=(yy-cy)/(125*k)
    ey2=np.where(ey>0,ey*1.0,ey*1.02); width=np.where(ey>0.2,1-0.32*(np.clip(ey-0.2,0,1))**1.3,1)
    r=(ex/width)**2+ey2**2
    m=r<1
    z=np.sqrt(np.clip(1-r,0,1)); lam=0.55+0.45*z-0.08*ex
    skin=np.stack([224*lam,172*lam,142*lam],-1); img[m]=skin[m]
    im=Image.fromarray(np.clip(img,0,255).astype('uint8')); 
    def soft(draw_fn, blur):
        layer=Image.new('RGBA',(w,h),(0,0,0,0)); draw_fn(ImageDraw.Draw(layer)); layer=layer.filter(ImageFilter.GaussianBlur(blur*k)); im.paste(layer,(0,0),layer)
    def E(d,x,y,a,b,c): d.ellipse([cx+(x-a)*k,cy+(y-b)*k,cx+(x+a)*k,cy+(y+b)*k],fill=c)
    # hair fringe
    soft(lambda d:d.pieslice([cx-96*k,cy-140*k,cx+96*k,cy-10*k],180,360,fill=(45,30,22,255)),2)
    # cheeks, eye sockets, nose shadow
    for s in(-1,1):
        soft(lambda d:E(d,s*50,38,24,16,(210,110,95,90)),8)
        soft(lambda d:E(d,s*37,-18,27,17,(150,95,75,130)),5)
    soft(lambda d:(E(d,-9,22,7,34,(150,100,78,120)),),5)
    soft(lambda d:E(d,3,18,5,30,(245,205,180,150)),4)
    soft(lambda d:(E(d,0,42,18,10,(190,130,105,220))),3)
    soft(lambda d:(E(d,-8,47,5,3,(70,35,28,255)),E(d,8,47,5,3,(70,35,28,255))),1)
    # brows
    soft(lambda d:[d.line([cx+s*(18)*k,cy-40*k,cx+s*38*k,cy-47*k,cx+s*60*k,cy-38*k],fill=(50,32,24,255),width=int(8*k)) for s in(-1,1)],1.2)
    # eyes
    for s in(-1,1):
        X=s*37; a=20; b=9*open_
        layer=Image.new('RGBA',(w,h),(0,0,0,0)); d=ImageDraw.Draw(layer)
        if b>1.2:
            E(d,X,-16,a,b,(246,243,240,255)); eye=layer.copy()
            iris=Image.new('RGBA',(w,h),(0,0,0,0)); d2=ImageDraw.Draw(iris)
            E(d2,X,-16,8.5,8.5,(88,58,36,255)); E(d2,X,-16,4,4,(12,8,8,255)); E(d2,X-3,-19,2,2,(255,255,255,255))
            a_=np.array(iris); mask=np.array(eye)[...,3]; a_[...,3]=np.minimum(a_[...,3],mask); layer=Image.alpha_composite(layer,Image.fromarray(a_)); d=ImageDraw.Draw(layer)
        box=[cx+(X-a)*k,cy+(-16-b)*k,cx+(X+a)*k,cy+(-16+b)*k]
        if b>1.2:
            d.arc(box,180,360,fill=(40,24,18,255),width=int(3.2*k)); d.arc(box,0,180,fill=(120,75,60,255),width=int(1.4*k))
        else: d.line([cx+(X-a)*k,cy-15*k,cx+X*k,cy-12*k,cx+(X+a)*k,cy-15*k],fill=(40,24,18,255),width=int(3.4*k))
        layer=layer.filter(ImageFilter.GaussianBlur(0.5*k)); im.paste(layer,(0,0),layer)
    # mouth
    mh=7+22*mouth
    soft(lambda d:(E(d,0,76,30,mh+2,(176,74,72,255)),E(d,0,77,24,max(1.5,mh-6),(90,28,32,255)) if mouth>.05 else d.line([cx-27*k,cy+76*k,cx+27*k,cy+76*k],fill=(110,40,42,255),width=int(2*k))),1)
    im=im.resize((W,H),Image.LANCZOS)
    a=np.array(im).astype(float)*light
    rng=np.random.default_rng(1); a+=rng.normal(0,2,a.shape)
    return Image.fromarray(np.clip(a,0,255).astype('uint8'))
if __name__=='__main__':
    os.makedirs('media',exist_ok=True)
    o=face(1); c=face(0); hlf=face(.45); o.save('media/open.png'); c.save('media/closed.png'); face(.55,mouth=.8).save('media/laugh.png')
    def video(name,seq):
        p=subprocess.Popen(['ffmpeg','-y','-loglevel','error','-f','rawvideo','-pix_fmt','rgb24','-s',f'{W}x{H}','-r','30','-i','-','-c:v','mjpeg','-q:v','4','-pix_fmt','yuvj420p',f'media/{name}.mjpeg'],stdin=subprocess.PIPE)
        for im,n in seq:
            b=im.tobytes()
            for _ in range(n): p.stdin.write(b)
        p.stdin.close(); p.wait()
    # 4 s open, then a 0.2 s blink, repeating
    video('blinker',[(o,36),(hlf,1),(c,5),(hlf,1),(o,2)]*3)
    video('open',[(o,30)])
    video('dark',[(face(1,light=.12),30)])
    two=Image.new('RGB',(W,H)); L=face(1,dx=0,scale=.8); two.paste(L.crop((160,0,480,480)),(0,0)); two.paste(L.crop((160,0,480,480)),(320,0)); two.save('media/two.png'); video('two',[(two,30)])
