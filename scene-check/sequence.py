"""OpenWorld • First Light. 24 frames per second. Every image comes from an OpenWorld capture."""
from PIL import Image,ImageDraw,ImageFont,ImageFilter,ImageEnhance,ImageChops
from functools import lru_cache
from pathlib import Path
import math,sys,subprocess
W,H=1920,1080
size=W,H
frames=1056
R=Image.Resampling
def unit(t):return min(1,max(0,t))
def smooth(t):
 t=unit(t);return t*t*(3-2*t)
def ease(t):return 1-(1-unit(t))**3
def window(n,a,b,d):return smooth((n-a)/d)*smooth((b-n)/d)
def fade(im,c,k):
 if k<=0:return im
 return Image.blend(im,Image.new('RGB',size,c),unit(k))
@lru_cache(maxsize=24)
def caption(text,px,weight=620,space=-.02,opt=30):
 f=ImageFont.truetype('assets/Inter.ttf',px*3)
 f.set_variation_by_axes([opt,weight])
 p=0;glyphs=[]
 for i,x in enumerate(text):
  glyphs.append((round(p),x))
  p+=f.getlength(text[i:i+2])-f.getlength(text[i+1:i+2])+px*3*space
 mask=Image.new('L',(math.ceil(p+px*3),px*5))
 d=ImageDraw.Draw(mask)
 for left,x in glyphs:d.text((left+px,px*3),x,255,f,anchor='ls')
 mask=mask.crop(mask.getbbox())
 return mask.resize(tuple(round(i/3) for i in mask.size),R.LANCZOS)
def letter(pic,mask,x,y,alpha,color='white'):
 if alpha<=0:return
 box=(round(x-mask.width/2),round(y-mask.height/2))
 pic.paste(color,box+(box[0]+mask.width,box[1]+mask.height),mask if alpha>=1 else mask.point(lambda z:z*alpha))
def crop(im,width,top,x=None):
 x=im.width/2 if x is None else x
 left=min(im.width-width,max(0,x-width/2))
 height=width*9/16
 top=min(im.height-height,max(0,top))
 return im.resize(size,R.BICUBIC,box=(left,top,left+width,top+height))
@lru_cache(maxsize=3)
def ui(name):
 p=Image.open('rushes/'+name+'.png').convert('RGB')
 # Optical focus on the untouched chat window. Keep all its own text, corners and glass.
 mask=Image.new('L',p.size)
 ImageDraw.Draw(mask).rounded_rectangle((784,88,1759,1342),35,fill=255)
 field=ImageEnhance.Brightness(p.filter(ImageFilter.GaussianBlur(14))).enhance(.77)
 return Image.composite(p,field,mask.filter(ImageFilter.GaussianBlur(.8)))
@lru_cache(maxsize=8)
def pointer(d):
 im=Image.new('RGBA',(172,200))
 a=ImageDraw.Draw(im)
 a.polygon([(14,12),(14,151),(51,116),(80,181),(110,166),(81,103),(132,103)],fill='#161616',outline='white',width=8)
 return im.resize((round(43*d/100),round(50*d/100)),R.LANCZOS)
def message(n):
 if n<225:
  k=smooth((n-120)/44)
  z=1.15+.96*k+.075*unit((n-153)/70)
  a=ui('ask' if n<155 else 'choice' if n<180 else 'sent' if n<205 else 'thinking')
  width=W*1.5/z
  top=1.5*(13+4*k)
  im=crop(a,width,top)
  if n<185:
   # The same pointer action as in ui.mjs. The browser screenshot itself omits the cursor.
   m=ease((n-126)/36)
   x=960+(1340-366*m-848)*z
   y=(804-544*m-top/1.5)*z
   cur=pointer(round(100-15*window(n,175,181,3)))
   if n>=179:cur=cur.copy();cur.putalpha(cur.getchannel('A').point(lambda v:v*(1-smooth((n-179)/6))))
   im.paste(cur,(round(x),round(y)),cur)
  return im
 if n<510:
  k=smooth((n-435)/74)
  return crop(ui('done'),1.5*W/(1.61+.094*k),1.5*(11+29*k))
 k=smooth((n-555)/74)
 return crop(ui('summary'),1.5*W/(2.03+.124*k),1.5*(14+8*k))
def curve(gain,shift,con):
 return [round(min(255,max(0,((v-95)*con+95)*g+b))) for g,b in zip(gain,shift) for v in range(256)]
tones={
 'dawn':curve((1.12,1.01,.87),(5,2,0),1.10),
 'prompt':curve((1.055,1.02,.99),(1,0,0),1.09),
 'track':curve((1.075,1.02,.97),(2,1,-1),1.11),
 'pass':curve((1.075,1.02,.97),(2,1,-1),1.11),
 'tower':curve((1.015,1,.975),(1,1,3),1.095),
 'keys':curve((1,1,.984),(2,2,0),1.1),
 'chair':curve((1,1.04,1.04),(1,2,3),1.045),
 'evening':curve((.95,1.023,1.05),(0,1,3),1.12)}
tones.update(home=curve((1.065,1.03,1.0),(4,3,3),1.03),exit=tones['prompt'],walk=tones['track'],group=tones['track'],arrival=tones['pass'])
def lens(full,amt,radius=8):
 if amt<=0:return full
 small=full.resize((480,270),R.BILINEAR)
 return Image.blend(full,small.filter(ImageFilter.GaussianBlur(radius/4)).resize(size,R.BILINEAR),amt)
@lru_cache(maxsize=1)
def foot():
 mask=Image.new('L',(1,H))
 mask.putdata([round(255*smooth((i-678)/334)) for i in range(H)])
 return mask.resize(size)
def rolloff(pic,b):
 if b>0:pic.paste((8,14,24),(0,0,W,H),foot().point(lambda v:v*b))
def title(pic,n,txt,start,end):
 w=window(n,start,end,8)
 rolloff(pic,.82*w)
 m=caption(txt,78,593,-.023)
 letter(pic,m,960,926+20*(1-ease((n-start)/11)),w)
def cinema(k,j):
 with Image.open('rushes/'+k+str(j)+'.jpg') as source:
  if source.size!=size:source=source.resize(size,R.LANCZOS)
  im=source.point(tones[k])
 return im
def frame(n):
 if n<165:return cinema('home',n-105)
 if n<270:return message(n-45)
 if n<312:return cinema('home',n-210)
 if n<357:return cinema('exit',n-312)
 if n<402:
  im=cinema('prompt',n-357)
  title(im,n,'Astra 6.3',356,403)
  return im
 if n<428:return cinema('walk',n-399)
 if n<477:return cinema('track',n-425)
 if n<522:return cinema('group',n-477)
 if n<552:return cinema('pass',n-522+1)
 if n<585:return cinema('arrival',n-552+13)
 n-=240
 if 435<=n<510 or 555<=n<630:return message(n)
 elif n<435:im=cinema('keys',n-393+2)
 elif n<555:
  im=cinema('chair',n-510+5)
  title(im,n,'Ask the Chairman.',509,556)
 else:raise ValueError(n)
 return im
if __name__=="__main__":
 start,end=map(int,sys.argv[1:])
 args=['ffmpeg','-hide_banner','-loglevel','error','-y','-threads','1','-f','rawvideo','-pixel_format','rgb24','-video_size','1920x1080','-framerate','24','-i','-','-an','-filter_threads','1','-vf','scale=out_color_matrix=bt709:out_range=tv,format=yuv420p','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-c:v','libx264','-preset','veryfast','-crf','15.5','-threads:v','1','-x264-params','lookahead-threads=1','-g','48','-video_track_timescale','12288',f'review/{start}.mp4']
 proc=subprocess.Popen(args,stdin=subprocess.PIPE)
 try:
  for n in range(start,end):proc.stdin.write(frame(n).tobytes())
 finally:proc.stdin.close()
 if proc.wait():sys.exit(1)
